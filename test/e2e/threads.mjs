import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const CDB = 'C:/Program Files (x86)/Windows Kits/10/Debuggers/x64/cdb.exe'
const run = (file, args, ms) => {
  try {
    return execFileSync(file, args, { encoding: 'utf8', timeout: ms, maxBuffer: 64 * 1024 * 1024, windowsHide: true })
  } catch (e) { return `${e.stdout ?? ''}\n${e.message.slice(0, 500)}` }
}

/**
 * What each thread of a hanging app is doing, and which programs are left. Only on Windows, where a hang can be inside a
 * call into the system. THREADS=full also gets the names inside Electron, which are a download of some hundred megabytes.
 */
export function threads(pid) {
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
