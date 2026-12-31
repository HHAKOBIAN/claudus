import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CDB = 'C:/Program Files (x86)/Windows Kits/10/Debuggers/x64/cdb.exe'
const run = (file, args, ms) => {
  try {
    return execFileSync(file, args, { encoding: 'utf8', timeout: ms, maxBuffer: 64 * 1024 * 1024, windowsHide: true })
  } catch (e) { return `${e.stdout ?? ''}\n${e.message.slice(0, 500)}` }
}

/**
 * What each thread of a hanging app is doing, and on Windows also which programs are left. A hang can be inside a call
 * into the system. THREADS=full also gets the names inside Electron on Windows, a download of some hundred megabytes.
 */
export function threads(pid) {
  if (process.platform === 'darwin') {
    const dir = mkdtempSync(join(tmpdir(), 'threads-'))
    const file = join(dir, 'sample.txt')
    const said = run('/usr/bin/sample', [String(pid), '1', '-mayDie', '-file', file], 20000)
    // Its first thread is the one that hangs. Electron's own functions have the wrong names here, so only those of macOS help.
    const first = existsSync(file) ? readFileSync(file, 'utf8').split('Call graph:')[1]?.split(/\n {4}\d+ Thread_|\n\nTotal number/)[1] : ''
    rmSync(dir, { recursive: true, force: true })
    return first ? `--- the first thread\n${first.split('\n').filter((l) => !/Electron Framework|unknown binary/.test(l)).map((l) => l.replace(/^[\s+!:|]*\d+ /, '')).join('\n')}` : said
  }
  if (process.platform !== 'win32') return ''
  const left = run('powershell.exe', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'claudus|conhost|openconsole|claude|powershell|cmd|electron' } | ForEach-Object { '{0} from {1} {2} {3}' -f $_.ProcessId, $_.ParentProcessId, $_.Name, ('' + $_.CommandLine).Substring(0, [Math]::Min(160, ('' + $_.CommandLine).Length)) }"], 20000)
  // The test tool starts the app through cmd.exe.
  const started = run('powershell.exe', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter 'ParentProcessId = ${pid}' | Where-Object { $_.Name -notmatch 'conhost' } | Select-Object -First 1).ProcessId`], 20000)
  pid = Number(started.trim()) || pid
  if (!existsSync(CDB)) return `--- programs\n${left}\n--- no debugger here`
  const look = (symbols, ms) => run(CDB, ['-p', String(pid), '-pv', '-y', symbols, '-c', '.lines -d; ~0kn 50; ~*kn 1a; qd'], ms)
  const system = 'srv*C:\\symbols*https://msdl.microsoft.com/download/symbols'
  let out = `--- programs\n${left}\n--- threads of ${pid}\n${look(system, 90000)}`
  if (process.env.THREADS === 'full') out += `\n--- with the names of Electron\n${look(`${system};srv*C:\\symbols*https://symbols.electronjs.org`, 600000)}`
  return out
}
