import { execFile } from 'node:child_process'
import { accessSync, constants, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { promisify } from 'node:util'

export const run = promisify(execFile)
const win = process.platform === 'win32'

let cached: Promise<NodeJS.ProcessEnv> | undefined

/** Apps opened from the Dock or a launcher don't get the shell's PATH, so ask the login shell for it. */
export function shellEnv(): Promise<NodeJS.ProcessEnv> {
  return (cached ??= load())
}
/** Looks again next time, for programs that were installed meanwhile. */
export const forgetEnv = (): void => void (cached = undefined)

async function load(): Promise<NodeJS.ProcessEnv> {
  const env: NodeJS.ProcessEnv = { ...process.env }
  if (win) {
    // Windows spells it "Path". process.env does not mind, a copy does, and with two spellings a program only gets one.
    for (const k of Object.keys(env)) if (k.toUpperCase() === 'PATH') delete env[k]
    env.PATH = process.env.PATH
    // Started from PowerShell 7, the older PowerShell would look for its commands in the folders of the new one, and lack
    // some of them. Without this, each finds its own. Anthropic's installer needs that.
    for (const k of Object.keys(env)) if (k.toUpperCase() === 'PSMODULEPATH') delete env[k]
  }
  // Don't pass on the identity of a Claude Code session this app may have been started from.
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION']) delete env[k]
  delete env.ELECTRON_RUN_AS_NODE
  // Started from an editor's terminal, Claude Code would attach the file open there to every message.
  delete env.CLAUDE_CODE_SSE_PORT
  env.CLAUDE_CODE_AUTO_CONNECT_IDE = 'false'
  if (!win && !process.env.CLAUDUS_CLAUDE) {
    try {
      const shell = env.SHELL || '/bin/sh'
      const { stdout } = await run(shell, ['-ilc', 'printf "\\n__PATH__%s__END__" "$PATH"'], { env, timeout: 5000 })
      const path = /__PATH__(.*)__END__/s.exec(stdout)?.[1]
      if (path) env.PATH = path
    } catch {
      // Keep the PATH we were started with.
    }
  }
  env.PATH = [env.PATH, join(homedir(), '.local', 'bin'), ...(win ? [] : ['/opt/homebrew/bin', '/usr/local/bin'])]
    .filter(Boolean)
    .join(delimiter)
  return env
}

/** Where a program is, empty when this computer does not have it. */
export async function findProgram(name: string): Promise<string> {
  const dirs = ((await shellEnv()).PATH ?? '').split(delimiter).filter(Boolean)
  const ends = win ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';') : ['']
  const runs = (file: string): boolean => {
    try {
      accessSync(file, constants.X_OK)
      return true
    } catch {
      return false
    }
  }
  const file = dirs.flatMap((d) => ends.map((e) => join(d, name + e))).find(runs) ?? ''
  // macOS has stand-ins for these. They open a window that offers to install the real one.
  if (process.platform === 'darwin' && file.startsWith('/usr/bin/')) {
    const ok = (program: string, ...args: string[]): Promise<boolean> => run(program, args).then(() => true, () => false)
    if (name === 'java' && !(await ok('/usr/libexec/java_home'))) return ''
    if (['git', 'python3', 'swift', 'make'].includes(name) && !(await ok('xcode-select', '-p'))) return ''
  }
  return file
}

export class ClaudeMissing extends Error {
  constructor() {
    super(
      win
        ? 'Claude Code was not found. Claudus needs the native Windows install (claude.exe).'
        : 'Claude Code was not found on your PATH.'
    )
  }
}

export async function claudePath(): Promise<string> {
  if (process.env.CLAUDUS_CLAUDE) return process.env.CLAUDUS_CLAUDE
  const env = await shellEnv()
  for (const dir of (env.PATH ?? '').split(delimiter)) {
    const file = join(dir, win ? 'claude.exe' : 'claude')
    if (dir && existsSync(file)) return file
  }
  throw new ClaudeMissing()
}
