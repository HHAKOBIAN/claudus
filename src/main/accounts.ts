import { existsSync } from 'node:fs'
import { mkdir, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { cleanName, idFor, isAccountId, parseAccounts, type Accounts, type Profile } from '../shared/accounts'
import { claudePath, run, shellEnv } from './env'
import { inUserData, readJson, writeJson } from './store'

/**
 * The accounts of this person. Claudus only tells Claude Code which folder to use. Signing in happens in Claude Code and in
 * the browser, and what comes out of it stays there: nothing here reads or keeps it.
 */
const home = (): string => process.env.CLAUDUS_HOME ?? homedir()
const file = (): string => inUserData('accounts.json')
let kept: Accounts | undefined
export const all = (): Accounts => (kept ??= parseAccounts(readJson(file())))
function keep(next: Accounts): void {
  kept = parseAccounts(next)
  writeJson(file(), kept)
}

export function profile(id = ''): Profile {
  const p = all().list.find((x) => x.id === id)
  if (!p) throw new Error('This account is not in Claudus any more.')
  return p
}
export const ids = (): string[] => all().list.map((p) => p.id)

/** Where Claude Code keeps what belongs to this account. */
export const dirOf = async (id = ''): Promise<string> => profile(id).dir || (await shellEnv()).CLAUDE_CONFIG_DIR || join(homedir(), '.claude')

/** With one of these, Claude Code would not use the sign-in of the account, but what the whole computer is set to. */
const SHARED = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_PROFILE', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_MANTLE', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY']
/** The first account keeps the environment as it is. Naming its usual folder would already make it another one on a Mac. */
export async function envOf(id = ''): Promise<NodeJS.ProcessEnv> {
  const { dir } = profile(id)
  const env = await shellEnv()
  if (!dir) return env
  const own: NodeJS.ProcessEnv = { ...env, CLAUDE_CONFIG_DIR: dir }
  for (const k of SHARED) delete own[k]
  return own
}

// ---- Adding and removing ----

/** Since this version, a Mac keeps the sign-in of each folder apart. Before it, the second one would replace the first. */
const APART = [2, 1, 326]
async function check(): Promise<void> {
  if (process.platform !== 'darwin') return
  const { stdout } = await run(await claudePath(), ['--version'], { env: await shellEnv(), timeout: 15000 })
  const has = (/(\d+)\.(\d+)\.(\d+)/.exec(stdout) ?? []).slice(1).map(Number)
  const i = APART.findIndex((n, at) => n !== has[at])
  if (i >= 0 && !(has[i] > APART[i])) throw new Error(`On a Mac this needs Claude Code ${APART.join('.')} or newer. Update it with "claude update", then try again.`)
}

const PREFIX = '.claude-'
const isFree = (id: string): boolean => !all().list.some((p) => p.id === id)

/** Accounts that were set up by hand, or taken off the list here. Only what is in the folder counts, and nothing is read. */
export async function found(): Promise<{ id: string; dir: string }[]> {
  // Someone can have made one of them the usual one.
  const usual = await dirOf()
  const names = (await readdir(home(), { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && e.name.startsWith(PREFIX))
  return names.map((e) => ({ id: e.name.slice(PREFIX.length), dir: join(home(), e.name) }))
    .filter(({ id, dir }) => isAccountId(id) && isFree(id) && dir !== usual && !all().list.some((p) => p.dir === dir) && existsSync(join(dir, '.claude.json')))
}

/** What the first account has that can be used by another one too. */
export async function shareable(): Promise<boolean> {
  const from = await dirOf()
  return existsSync(join(from, 'CLAUDE.md')) || existsSync(join(from, 'rules'))
}

/** instructions: also follows what the person wrote for all projects. A change there then counts for both. */
export async function add(name: string, instructions: boolean): Promise<string> {
  const wanted = cleanName(name)
  if (!wanted) throw new Error('Give the account a name.')
  if (all().list.some((p) => p.name.toLowerCase() === wanted.toLowerCase())) throw new Error(`You have an account called ${wanted} already.`)
  await check()
  const id = idFor(wanted, (x) => !isFree(x) || existsSync(join(home(), PREFIX + x)))
  const dir = join(home(), PREFIX + id)
  // Only for this person, like the folder that Claude Code makes.
  await mkdir(dir, { mode: 0o700 })
  if (instructions) await share(dir).catch(async (e) => {
    await rm(dir, { recursive: true, force: true })
    throw e
  })
  keep({ ...all(), list: [...all().list, { id, name: wanted, dir }] })
  return id
}

/** Claude Code reads these from the folder of the account only. An import and a link are its own way to have them in two. */
async function share(to: string): Promise<void> {
  const from = await dirOf()
  const usual = from === join(homedir(), '.claude')
  if (existsSync(join(from, 'CLAUDE.md'))) await writeFile(join(to, 'CLAUDE.md'), `@${usual ? '~/.claude' : from.replaceAll('\\', '/')}/CLAUDE.md\n`)
  // On Windows, only this kind of link needs no special rights.
  if (existsSync(join(from, 'rules'))) await symlink(join(from, 'rules'), join(to, 'rules'), 'junction')
}

/** One of the folders from found(). */
export async function use(id: string): Promise<string> {
  const f = (await found()).find((x) => x.id === id)
  if (!f) throw new Error('That folder is not there any more.')
  await check()
  const name = cleanName(id.replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase())) || id
  const taken = (n: string): boolean => all().list.some((p) => p.name.toLowerCase() === n.toLowerCase())
  keep({ ...all(), list: [...all().list, { ...f, name: taken(name) ? cleanName(`${name.slice(0, 20)} 2`) : name }] })
  return id
}

export function rename(id: string, name: string): void {
  const wanted = cleanName(name)
  profile(id)
  if (!wanted) throw new Error('Give the account a name.')
  if (all().list.some((p) => p.id !== id && p.name.toLowerCase() === wanted.toLowerCase())) throw new Error(`You have an account called ${wanted} already.`)
  keep({ ...all(), list: all().list.map((p) => (p.id === id ? { ...p, name: wanted } : p)) })
}

/** Takes it off the list. Its folder stays, with the chats and the sign-in. */
export function forget(id: string): void {
  if (!profile(id).id) throw new Error('This is the account that Claude Code uses by itself.')
  keep({ ...all(), list: all().list.filter((p) => p.id !== id) })
}

/** The next chat in this project starts with the same account. */
export function remember(folder: string, id: string): boolean {
  const { used } = all()
  if ((used[folder] ?? '') === id) return false
  // The latest last, so that the oldest ones go when there are many.
  const { [folder]: _, ...others } = used
  const next = Object.entries(id ? { ...others, [folder]: id } : others).slice(-200)
  keep({ ...all(), used: Object.fromEntries(next) })
  return true
}
