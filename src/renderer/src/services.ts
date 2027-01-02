import { computed, reactive, ref } from 'vue'
import { connectionName, connectionOf, serviceById, type Connection, type Ending, type Own } from '../../shared/services'
import { accountOf } from './account'
import { inBrowser } from './settings'
import { message, toast } from './store'
import { holder } from './tools'

/** What Claude Code said about the services of each account, the last time it was asked. */
const known = reactive({} as Record<string, { all: Connection[]; off: boolean }>)
export const connections = computed(() => known[holder.value]?.all ?? [])
/** Connections of the claude.ai account are switched off in the settings of Claude Code. */
export const accountOff = computed(() => !!known[holder.value]?.off)
export const asked = computed(() => !!known[holder.value])
export const checking = ref(false)
/** Something changed while Claude Code was still looking, so it has to look once more. */
let stale = false
/** Why the list could not be read, and why the last thing someone wanted did not work. The list is read again after that. */
const unread = ref('')
const problem = ref('')
export const servicesError = computed(() => problem.value || unread.value)

/**
 * Someone signs in to this right now. key: a service of the list, or the name of a connection. page: the browser has its
 * page, and Claude Code says when it is done. claude: it happens on claude.ai, so Claude Code is asked when they come back.
 */
export const pending = ref<{ key: string; name: string; account: string; how: 'page' | 'claude' } | null>(null)
/** Connections on claude.ai can only be made there. */
export const ON_CLAUDE = 'https://claude.ai/customize/connectors'

/** Claude Code knocks at each of them, which takes some seconds. */
export async function loadServices(): Promise<void> {
  if (checking.value) return void (stale = true)
  checking.value = true
  stale = false
  const account = holder.value
  try {
    known[account] = await window.api.services(account)
    unread.value = ''
    arrived()
  } catch (e) {
    unread.value = message(e)
  } finally {
    checking.value = false
  }
  // Or another account was chosen meanwhile.
  if (stale || holder.value !== account) await loadServices()
}
function arrived(): void {
  const p = pending.value
  if (p?.how !== 'claude' || p.account !== holder.value) return
  const service = serviceById(p.key)
  const now = service ? connectionOf(connections.value, service) : connections.value.find((c) => c.name === p.key)
  if (now?.link === 'connected') ready(p.name)
}
function ready(name: string): void {
  pending.value = null
  toast(`${name} is connected. Every chat you start from now on has it.`)
}
addEventListener('focus', () => { if (pending.value?.how === 'claude') void loadServices() })

/** Services of Google and others only work through the claude.ai account, and not with an API key. */
export const hasAccount = computed(() => { const a = accountOf(holder.value); return !a || a.method === 'claude.ai' })

async function wait(key: string, name: string, run: (account: string) => Promise<Ending>): Promise<boolean> {
  if (pending.value) return false
  const account = holder.value
  pending.value = { key, name, account, how: 'page' }
  problem.value = ''
  try {
    const how = await run(account)
    if (how === 'browser') {
      pending.value = { key, name, account, how: 'claude' }
      return true
    }
    if (how === 'connected') ready(name)
    return how === 'connected'
  } catch (e) {
    problem.value = `${name}: ${message(e)}`
    return false
  } finally {
    if (pending.value?.how === 'page') pending.value = null
    await loadServices()
  }
}
export function connect(id: string): void {
  const s = serviceById(id)
  if (!s || pending.value) return
  if (s.url) return void wait(id, s.name, (account) => window.api.serviceConnect({ id }, account))
  problem.value = ''
  pending.value = { key: id, name: s.name, account: holder.value, how: 'claude' }
  inBrowser(ON_CLAUDE)
}
export const connectOwn = (wanted: Own): Promise<boolean> => wait(wanted.name, wanted.name, (account) => window.api.serviceConnect({ ...wanted }, account))
/** For one that Claude Code has already. */
export const signInTo = (c: Connection, key = c.name): void => void wait(key, serviceById(key)?.name ?? connectionName(c), (account) => window.api.serviceSignIn(c.name, account))
export function openAgain(): void {
  if (pending.value?.how === 'claude') inBrowser(ON_CLAUDE)
  else void window.api.serviceAgain()
}
export function stopWaiting(): void {
  if (pending.value?.how === 'claude') pending.value = null
  else void window.api.serviceCancel()
}
export async function disconnect(c: Connection, name: string): Promise<boolean> {
  problem.value = ''
  try {
    await window.api.serviceDisconnect(c.name, holder.value)
    toast(`${name} is disconnected.`)
    return true
  } catch (e) {
    problem.value = message(e)
    return false
  } finally {
    await loadServices()
  }
}
