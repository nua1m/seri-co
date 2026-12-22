import { execFile } from 'node:child_process'

export function openBrowser(url) {
  console.log('Open ' + url + ' and choose Ask Seri.')
  if (process.platform !== 'win32') return
  // Windows only needs the system directory. Keep provider credentials in Node.
  const { SystemRoot } = process.env
  execFile(
    SystemRoot + '\\System32\\rundll32.exe',
    ['url.dll,FileProtocolHandler', url],
    { windowsHide: true, env: { SystemRoot, WINDIR: SystemRoot } },
    (error) => {
      if (error) console.log('Please open the link above manually.')
    },
  )
}
