import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { commandLine, isServer, sshHosts, type Snippet } from '../shared/snippets'
import { findProgram, shellEnv } from './env'

const win = process.platform === 'win32'

/** The settings of ssh, with the files they include. Keys and everything else in that folder stay closed. */
async function config(file: string, depth = 0): Promise<string> {
  const text = await readFile(file, 'utf8').catch(() => '')
  if (depth > 3) return text
  const lines = await Promise.all(text.split(/\r?\n/).map(async (line) => {
    const paths = /^\s*include(?:\s*=\s*|\s+)(.+?)\s*$/i.exec(line)?.[1]
    if (!paths) return line
    const all = await Promise.all((paths.match(/"[^"]+"|\S+/g) ?? []).map(async (p) => {
      const path = p.replaceAll('"', '').replace(/^~(?=[\\/])/, home())
      const at = isAbsolute(path) ? path : join(home(), '.ssh', path)
      if (!/[*?]/.test(at)) return [at]
      const like = new RegExp(`^${at.slice(dirname(at).length + 1).replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*').replaceAll('?', '.')}$`)
      return (await readdir(dirname(at)).catch(() => [])).filter((n) => like.test(n)).sort().map((n) => join(dirname(at), n))
    }))
    return (await Promise.all(all.flat().map((f) => config(f, depth + 1)))).join('\n')
  }))
  return lines.join('\n')
}
const home = (): string => process.env.CLAUDUS_HOME ?? homedir()

/** Servers this computer has a name for. Whether they let anybody in shows when something runs there. */
export const servers = async (): Promise<string[]> => sshHosts(await config(join(home(), '.ssh', 'config')))

/** Git for Windows brings the shell that most commands in answers are written for. */
async function gitBash(): Promise<string> {
  const git = await findProgram('git')
  return [process.env.CLAUDE_CODE_GIT_BASH_PATH, git && resolve(dirname(git), '../bin/bash.exe'), join(process.env.PROGRAMFILES ?? '', 'Git/bin/bash.exe')].find((p) => p && existsSync(p)) || ''
}

/** How to start it in a terminal: here in the folder of the project, or on a server in the folder one arrives in. */
export async function start(req: Pick<Snippet, 'runs' | 'text'> & { server: string }): Promise<{ file: string; args: string[] }> {
  const { runs, text, server } = req
  if (typeof text !== 'string' || !text.trim() || text.includes('\0')) throw new Error('There is nothing to run')
  // More does not fit in one command. Such a script is better saved.
  if (text.length > (win ? 24_000 : 90_000)) throw new Error('This is too long to run from here. Download it and run the file.')
  if (server) {
    if (!isServer(server) || !(await servers()).includes(server)) throw new Error('That server is not in the settings of ssh any more.')
    const ssh = process.env.CLAUDUS_SSH ?? (await findProgram('ssh'))
    if (!ssh) throw new Error('SSH was not found on this computer.')
    // With a terminal there, so that it can ask for a password.
    return { file: ssh, args: ['-t', server, commandLine(req)] }
  }
  if (runs === 'powershell') {
    const file = win ? 'powershell.exe' : await findProgram('pwsh')
    if (!file) throw new Error('This is for PowerShell, which is not on this computer.')
    // A new Windows refuses every script, also the one that npm is. This is for this run only.
    return { file, args: ['-NoLogo', '-NoProfile', ...(win ? ['-ExecutionPolicy', 'Bypass'] : []), '-Command', text] }
  }
  if (!win) return { file: (await shellEnv()).SHELL || '/bin/sh', args: ['-ilc', runs === 'sh' ? text : commandLine(req)] }
  const bash = await gitBash()
  if (!bash) throw new Error('This is for the shell of Mac and Linux. On Windows it needs Git for Windows.')
  return { file: bash, args: ['-lc', runs === 'sh' ? text : commandLine(req)] }
}
