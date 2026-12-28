import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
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
