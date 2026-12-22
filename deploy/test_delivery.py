"""Exercise the actual production supervisor using disposable websites and no secrets."""
import io
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
import time
import unittest
from unittest.mock import patch
from urllib.request import urlopen

import receive

FIXTURE = """
import { createServer } from 'node:http'
createServer((req, res) => {
  if (req.url === '/') res.end('<button id="ask-seri"></button><script src="/assets/index-1.js"></script>')
  else if (req.url === '/assets/index-1.js') res.end('console.log(1)')
  else {res.writeHead(404);res.end()}
}).listen(Number(process.env.PORT), '127.0.0.1')
"""


def build(files):
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode='w:gz') as tar:
        for name, body in files.items():
            item = tarfile.TarInfo(name)
            item.size = len(body)
            tar.addfile(item, io.BytesIO(body.encode()))
    return data.getvalue()


class DeliveryTests(unittest.TestCase):
    def test_rejects_unsafe_paths_and_incomplete_builds(self):
        with tempfile.TemporaryDirectory() as directory:
            for path in ('../outside', 'server/../x', '/etc/config', 'server/only.mjs'):
                with self.assertRaises(ValueError):
                    receive.unpack(build({path: 'x'}), Path(directory))

    def test_switch_and_failed_release(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            first, second, broken = (c * 40 for c in 'abc')
            for sha in (first, second, broken):
                folder = root / 'builds' / sha
                folder.mkdir(parents=True)
                receive.unpack(build({
                    'server/index.mjs': FIXTURE if sha != broken else 'process.exit(1)',
                    'server/chat/planner.txt': 'sample',
                    'src/studio.json': '{}', 'src/faq.json': '[]', 'dist/index.html': 'sample',
                }), folder)
            with patch.object(receive, 'ROOT', root), patch.object(receive, 'SITE', 'http://127.0.0.1:4281'):
                receive.point(first)
                app = subprocess.Popen(
                    ['node', str(Path(__file__).with_name('serve.mjs')), str(root)],
                    env={**os.environ, 'PORT':'4281', 'SERI_PUBLIC_ORIGIN':''},
                )
                try:
                    self.assertTrue(receive.healthy(first))
                    receive.activate(second)
                    self.assertTrue(receive.healthy(second))
                    # The failed worker never replaces the good one.
                    receive.point(broken)
                    time.sleep(1.5)
                    self.assertTrue(receive.healthy(second))
                    receive.point(second)
                    real = receive.healthy
                    with patch.object(receive, 'healthy', side_effect=lambda sha: sha != broken and real(sha)):
                        with self.assertRaises(RuntimeError):
                            receive.activate(broken)
                    self.assertEqual((root / 'desired').read_text().strip(), second)
                    receive.activate(first)
                    with urlopen(receive.SITE+'/__release') as response:
                        self.assertEqual(json.load(response)['sha'], first)
                finally:
                    app.terminate()
                    app.wait(timeout=8)


if __name__ == '__main__':
    unittest.main()
