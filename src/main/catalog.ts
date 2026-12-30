import { app } from 'electron'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { byName, CATALOG, isPluginId, marketplace, parseAdded, PARTS, type Added, type Found, type Part, type PartId } from '../shared/catalog'
import { browserPath } from './browsers'
import { envOf } from './accounts'
import { ownDir } from './claude'
import { claudePath, findProgram, forgetEnv, run, shellEnv } from './env'
import { elsewhere } from './have'
import { checkRoot } from './roots'
import { inUserData } from './store'

const win = process.platform === 'win32'

/**
 * Tools and skills for Claude itself. Claude Code calls them plugins and gets them from a list, a "marketplace".
 * Ours is a folder this app writes: the skills are the files in catalog/, so what you get is what was read.
 */
const folder = (): string => inUserData('catalog')

async function filesIn(dir: string, at = ''): Promise<string[]> {
  const all = await Promise.all((await readdir(join(dir, at), { withFileTypes: true }).catch(() => [])).map((e) =>
    e.isDirectory() ? filesIn(dir, join(at, e.name)) : [join(at, e.name)]))
  return all.flat()
}

/** Claude Code reads this folder each time it starts, so only what differs is written. */
async function write(): Promise<void> {
  const from = join(app.getAppPath(), 'catalog')
  const wanted = new Map<string, Buffer>()
  for (const item of CATALOG) {
    // A tool has no files of its own. Its folder still has to be there.
    if (item.server) wanted.set(join(item.id, 'README.md'), Buffer.from(`# ${item.name}\n\n${item.about}\n\n${item.source}\n`))
    else for (const f of await filesIn(join(from, item.id))) wanted.set(join(item.id, f), await readFile(join(from, item.id, f)))
  }
  const list = marketplace(process.platform, !!(await chrome()))
  wanted.set(join('.claude-plugin', 'marketplace.json'), Buffer.from(JSON.stringify(list, null, 2)))
  for (const [f, data] of wanted) {
    const to = join(folder(), f)
    if (await readFile(to).then((old) => old.equals(data), () => false)) continue
    await mkdir(join(to, '..'), { recursive: true })
    await writeFile(to, data)
  }
  for (const f of await filesIn(folder())) if (!wanted.has(f)) await rm(join(folder(), f), { force: true })
}

/** A newer Claudus brings newer versions, for people who use the list. */
export const refresh = (): Promise<void> => (existsSync(folder()) ? write() : Promise.resolve())

/** Each account has its own. */
async function plugin(account: string, ...args: string[]): Promise<string> {
  const asked = run(await claudePath(), ['plugin', ...args, '--json'], { env: await envOf(account), cwd: ownDir(), timeout: 90000, maxBuffer: 16 * 1024 * 1024 })
  asked.child.stdin?.end()
  return asked.then((r) => r.stdout, (e: { stdout?: string; stderr?: string; killed?: boolean }) => {
    let why = e.killed ? 'Claude Code took too long to answer.' : e.stderr?.trim()
    try {
      why = JSON.parse(e.stdout?.trim().split('\n').at(-1) ?? '').message || why
    } catch { /* An older version answers in words. */ }
    throw new Error(/unknown (?:option|command)/i.test(why ?? '') ? 'This needs a newer Claude Code. Update it with "claude update".' : why || 'Claude Code could not do that.')
  })
}

/** What Claude has: added for every project, and from elsewhere. root: the open project, empty without one. */
export async function list(root: string, account: string): Promise<{ added: Added[]; found: Found[] }> {
  // The folder an agent came from is not always open itself. Then only what every project has is known.
  let at = ''
  try {
    at = root && checkRoot(root)
  } catch { /* Not open. */ }
  const said = await plugin(account, 'list')
  return { added: parseAdded(said), found: await elsewhere(said, at, account) }
}

export async function add(id: string, account: string): Promise<void> {
  const item = byName(id)
  if (!item) throw new Error('Unknown tool')
  await write()
  await plugin(account, 'marketplace', 'add', folder())
  await plugin(account, 'install', `${item.id}@claudus`)
}
/** What one account has from this window's list, for another one as well. Says how many there were. */
export async function copy(from: string, to: string): Promise<number> {
  const has = new Set(parseAdded(await plugin(to, 'list')).map((a) => a.id))
  const all = parseAdded(await plugin(from, 'list')).filter((a) => a.from === 'claudus' && a.on && byName(a.name) && !has.has(a.id))
  // One after another, because each of them changes the same file.
  for (const a of all) await add(a.name, to)
  return all.length
}
const known = (id: unknown): string => {
  if (!isPluginId(id)) throw new Error('Unknown tool')
  return id
}
export const enable = async (id: string, on: boolean, account: string): Promise<void> => void (await plugin(account, on ? 'enable' : 'disable', known(id), '--scope', 'user'))
export const remove = async (id: string, account: string): Promise<void> => void (await plugin(account, 'uninstall', known(id), '--scope', 'user'))

// ---- What the tools need on this computer ----

const chrome = async (): Promise<string> => ((await browserPath('chrome')) ? 'installed' : '')

async function version(program: string): Promise<string> {
  const env = await shellEnv()
  // Without Apple's tools, macOS answers a question about its git or Python with a window that offers to install them.
  if (process.platform === 'darwin' && ['git', 'python3'].includes(program) && !(await findProgram(program))) return ''
  const out = await run(program, ['--version'], { env, timeout: 10000 }).then((r) => r.stdout, () => '')
  return /\d+(?:\.\d+)+/.exec(out)?.[0] ?? ''
}

export async function computer(): Promise<Part[]> {
  // Something may have been installed since the last look.
  forgetEnv()
  const claude = await claudePath().catch(() => '')
  const look: Record<PartId, () => Promise<string>> = {
    claude: async () => (claude ? version(claude) : ''), git: () => version('git'), node: () => version('node'), chrome,
    python: () => version(win ? 'python' : 'python3'), gh: () => version('gh')
  }
  return Promise.all(PARTS.map(async (p) => ({ id: p.id, version: await look[p.id]() })))
}
