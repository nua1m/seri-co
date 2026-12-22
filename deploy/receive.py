"""Fixed SSH command for the Seri deployment key. No shell or Docker access."""
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tarfile
import tempfile
import time
from urllib.request import urlopen

ROOT = Path.home() / 'seri-co' / 'cd'
SITE = 'https://seri.nuaim.my'
REPO = 'https://github.com/nua1m/seri-co.git'
MAX = 16 * 1024 * 1024


def main_head():
    return subprocess.check_output(
        ['git', 'ls-remote', '--exit-code', REPO, 'refs/heads/main'],
        timeout=15, text=True
    ).split()[0]


def unpack(payload, target):
    """Only create plain files in an empty private staging directory."""
    total = 0
    with tarfile.open(fileobj=io.BytesIO(payload), mode='r|gz') as archive:
        for i, item in enumerate(archive):
            if i > 500 or not re.fullmatch(
                r'(dist|server|design|src)(/[A-Za-z0-9_@][A-Za-z0-9_.@-]*)*/?', item.name
            ):
                raise ValueError('Unexpected release path')
            if item.isdir():
                continue
            total += item.size
            if not item.isreg() or item.size < 0 or total > MAX:
                raise ValueError('Invalid entry or size')
            dest = target / item.name
            dest.parent.mkdir(parents=True, exist_ok=True)
            with dest.open('xb') as f:
                shutil.copyfileobj(archive.extractfile(item), f)
    for required in ['server/index.mjs','server/chat/planner.txt','dist/index.html','src/faq.json','src/studio.json']:
        if not (target / required).is_file():
            raise ValueError('Incomplete release')
    (target / '.data').symlink_to('/state')


def point(sha):
    if not re.fullmatch('[a-f0-9]{40}', sha):
        raise ValueError('Bad revision')
    staged = ROOT / 'desired.tmp'
    staged.write_text(sha + '\n')
    staged.replace(ROOT / 'desired')


def healthy(sha):
    for _ in range(14):
        time.sleep(1)
        try:
            with urlopen(SITE + '/__release', timeout=3) as resp:
                if json.load(resp).get('sha') != sha:
                    continue
            with urlopen(SITE + '/', timeout=4) as resp:
                html = resp.read(150000).decode()
            asset = re.search(r'src="(/assets/index-[\w-]+\.js)"', html)
            if 'id="ask-seri"' in html and asset:
                with urlopen(SITE + asset[1], timeout=4) as resp:
                    if resp.status == 200 and resp.read(1):
                        return True
        except (OSError, ValueError):
            continue
    return False


def activate(sha):
    old = (ROOT / 'desired').read_text().strip()
    if old == sha and healthy(sha):
        return
    committed = False
    try:
        point(sha)
        if not healthy(sha):
            raise RuntimeError('New release failed HTTPS checks')
        (ROOT / 'previous').write_text(old + '\n')
        committed = True
    finally:
        if not committed:
            point(old)
            print('Restored previous revision. HTTPS ready:', healthy(old), flush=True)
    print('PASS production revision, HTML and compiled app:', sha, flush=True)


def deliver():
    command = os.environ.get('SSH_ORIGINAL_COMMAND','')
    if not command and sys.argv[1:] == ['--rollback']:
        return activate((ROOT / 'previous').read_text().strip())
    match = re.fullmatch(r'publish ([0-9a-f]{40}) ([0-9a-f]{64})', command)
    if not match:
        raise ValueError('Only publish is permitted')
    sha, digest = match.groups()
    signal.alarm(45)
    payload = sys.stdin.buffer.read(MAX + 1)
    signal.alarm(0)
    if len(payload) > MAX or hashlib.sha256(payload).hexdigest() != digest:
        raise ValueError('Release digest or size mismatch')
    builds = ROOT / 'builds'
    with tempfile.TemporaryDirectory(dir=builds) as stage:
        unpack(payload, Path(stage))
        if main_head() != sha:
            raise ValueError('Superseded by newer main')
        dest = builds / sha
        if not dest.exists():
            Path(stage).rename(dest)
    activate(sha)
    # Preserve both rollback targets, including on a retry.
    keep = {sha, (ROOT / 'previous').read_text().strip()}
    for path in builds.iterdir():
        if re.fullmatch('[0-9a-f]{40}', path.name) and path.name not in keep:
            if time.time() - path.stat().st_mtime > 86400:
                shutil.rmtree(path)


if __name__ == '__main__':
    os.umask(0o077)
    with (ROOT / 'lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        deliver()
