import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isSignedIn, parseConnections, refusedAddress, serviceById, signInError, signInPage, type Connection, type Ending, type Wanted } from '../shared/services'
import { dirOf, envOf } from './accounts'
import { openLink } from './browsers'
import { ownDir } from './claude'
import { claudePath, run, shellEnv } from './env'
import * as ptys from './pty'

/**
 * Services on the internet that Claude can use. Claude Code does the work and keeps the sign-in: this only runs its
 * commands, and opens the page to sign in. In the folder of the app, so nothing of a project is started for it.
 */
async function mcp(account: string, ...args: string[]): Promise<string> {
  const asked = run(await claudePath(), ['mcp', ...args], { env: await envOf(account), cwd: ownDir(), timeout: 90000, maxBuffer: 4 * 1024 * 1024 })
  asked.child.stdin?.end()
  return asked.then((r) => r.stdout, (e: { stdout?: string; stderr?: string; killed?: boolean }) => {
    const why = e.killed ? 'Claude Code took too long to answer.' : signInError(e.stderr || e.stdout || '')
    throw new Error(/unknown (?:option|command)/i.test(why) ? OLD : why || 'Claude Code could not do that.')
  })
}
const OLD = 'This needs a newer Claude Code. Update it with "claude update".'

/** off: Claude Code is told to leave out what belongs to the claude.ai account. */
export async function list(account: string): Promise<{ all: Connection[]; off: boolean }> {
  const settings = await readFile(join(await dirOf(account), 'settings.json'), 'utf8').then((t) => JSON.parse(t), () => ({}))
  const all = parseConnections(await mcp(account, 'list'))
  return { all, off: settings?.disableClaudeAiConnectors === true || (await shellEnv()).ENABLE_CLAUDEAI_MCP_SERVERS === 'false' }
}

/** The page where each window waits for someone to sign in. */
const pages = new Map<number, string>()
const cancelled = new Set<number>()
const ID = 'connect'

export async function signIn(owner: number, name: string, account: string): Promise<Ending> {
  if (pages.has(owner)) throw new Error('Another sign-in is still open. Finish it or cancel it first.')
  pages.set(owner, '')
  cancelled.delete(owner)
  let said = ''
  try {
    return await new Promise<Ending>((done, fail) => {
      const hear = (data: string): void => {
        said = (said + data).slice(-64000)
        if (pages.get(owner)) return
        const page = signInPage(said)
        if (!page) return
        pages.set(owner, page)
        // Where the person is signed in already, and not in a tab of this app.
        void openLink(page)
      }
      // So wide that no address is broken into lines.
      ptys.open(owner, ID, { kind: 'connect', name, account }, 4000, 30, hear, ({ code }) => {
        if (cancelled.has(owner)) done('cancelled')
        else if (code) fail(new Error(/unknown (?:option|command)/i.test(said) ? OLD : signInError(said) || 'The sign-in did not work.'))
        else done(isSignedIn(said) ? 'connected' : 'browser')
      }).catch(fail)
    })
  } finally {
    pages.delete(owner)
    cancelled.delete(owner)
  }
}
export function cancel(owner: number): void {
  if (!pages.has(owner)) return
  cancelled.add(owner)
  ptys.close(owner, ID)
}
/** Opens the page once more, for example after its tab was closed. */
export const again = async (owner: number): Promise<void> => { const page = pages.get(owner); if (page) await openLink(page) }

/** Adds it for all projects, and signs in. When that does not work out, nothing stays behind. */
export async function connect(owner: number, wanted: Wanted, account: string): Promise<Ending> {
  const known = 'id' in wanted ? serviceById(wanted.id) : undefined
  const { name, url = '' } = 'id' in wanted ? { name: wanted.id, url: known?.url } : wanted
  if (!/^[a-z\d][\w-]{0,63}$/i.test(name)) throw new Error('Use letters, digits and "-" for the name.')
  const why = refusedAddress(url)
  if (why) throw new Error(why)
  await mcp(account, 'add', '--transport', 'http', '--scope', 'user', name, url)
  try {
    // Of the list, everything wants a sign-in. Something else can be open to all, or not there.
    if (!known) {
      const [is] = parseConnections(`${name}: ${url} - ${/Status: (.+)/.exec(await mcp(account, 'get', name))?.[1] ?? ''}`)
      if (is?.link === 'connected') return 'connected'
      if (is?.link !== 'sign-in') throw new Error('Nothing that Claude could use answered at this address.')
    }
    const how = await signIn(owner, name, account)
    if (how === 'cancelled') await forget(name, account)
    return how
  } catch (e) {
    await forget(name, account).catch(() => {})
    throw e
  }
}
const forget = async (name: string, account: string): Promise<void> => void (await mcp(account, 'remove', name, '--scope', 'user'))

/** Signs out. What was added for the person goes too. What comes with a plugin or the account stays where it is. */
export async function disconnect(name: string, account: string): Promise<void> {
  const it = parseConnections(await mcp(account, 'list')).find((c) => c.name === name)
  if (!it) return
  if (it.from === 'account') throw new Error('This belongs to your claude.ai account. Remove it there.')
  // Without a sign-in there is nothing to sign out of.
  await mcp(account, 'logout', name).catch((e) => { if (it.from === 'plugin') throw e })
  if (it.from === 'yours') await forget(name, account)
}
