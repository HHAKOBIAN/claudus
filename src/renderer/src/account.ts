import { computed, reactive, ref, watch } from 'vue'
import type { Profile } from '../../shared/accounts'
import { mergeLimits, type Account, type Limit, type SessionStats } from '../../shared/usage'
import { accounts, current, loadAccounts, pickAccount, profileOf, several } from './accounts'
import { refreshModels, startModels } from './models'
import { closePane, fail, login, openFolder, project, selected, state, toast } from './store'

/** What is known of one account. asked: the plan limits when Claude Code was asked for them last. */
interface Known { account: Account | null; asked: { at: number; limits: Limit[] }; loading: boolean; failed: boolean }
const NOTHING: Known = { account: null, asked: { at: 0, limits: [] }, loading: false, failed: false }
const known = reactive({} as Record<string, Known>)
function hold(id: string): Known {
  known[id] ??= { ...NOTHING }
  // Read again, because "??=" gives back the plain object.
  return known[id]
}
export const now = ref(Date.now())
const all = ref<SessionStats[]>([])

export const accountOf = (id: string): Account | null => known[id]?.account ?? null
export const limitsOf = (id: string): Limit[] => {
  const k = known[id]
  return k?.account?.signedIn ? mergeLimits(k.asked, all.value.filter((s) => (s.account ?? '') === id), now.value) : []
}
export function planOf(a: Account | null): string {
  if (!a?.signedIn) return ''
  if (a.plan) return a.plan[0].toUpperCase() + a.plan.slice(1)
  return a.method.startsWith('api_key') ? 'API key' : a.method === 'third_party' ? 'Provider' : 'Signed in'
}

// ---- The account of what is on screen ----

export const account = computed(() => accountOf(current.value))
export const usage = computed(() => known[current.value] ?? NOTHING)
/** When Claude Code was asked last. The figures of its status line are not as exact. */
export const usageAt = computed(() => usage.value.asked.at)
export const limits = computed(() => limitsOf(current.value))
export const stats = computed(() => all.value.find((s) => s.sessionId === selected.value?.sessionId) ?? null)
export const version = computed(() => [...all.value].sort((a, b) => b.at - a.at)[0]?.version ?? '')

/** Someone else provides Claude (Amazon Bedrock, a gateway…), so there is no Claude login to change here. */
export const external = computed(() => account.value?.method === 'third_party')
export const planName = computed(() => planOf(account.value))

const askedAt = new Map<string, number>()
/** age: only when the last answer is older than this. */
export async function refreshUsage(age = 0, id = current.value): Promise<void> {
  const k = hold(id)
  if (k.loading || k.account?.method !== 'claude.ai' || Date.now() - (askedAt.get(id) ?? 0) < age) return
  k.loading = true
  askedAt.set(id, Date.now())
  if (id === current.value) {
    clearTimeout(soon)
    soon = undefined
  }
  const who = k.account.email
  try {
    const next = await window.api.usage(id)
    if (k.account?.email !== who) return
    // Without figures, Claude Code could not reach its server. The last ones are still better than none.
    k.failed = !next.limits.length && !!k.asked.limits.length
    if (!k.failed) k.asked = next
  } catch {
    k.failed = true
  } finally {
    k.loading = false
    now.value = Date.now()
  }
}
let soon: ReturnType<typeof setTimeout> | undefined
/** Asking starts Claude Code for a few seconds, so once a minute is enough. The last change is never missed. */
function refreshSoon(): void {
  if (document.hidden) return
  soon ??= setTimeout(() => { soon = undefined; void refreshUsage() }, Math.max(1500, (askedAt.get(current.value) ?? 0) + 60000 - Date.now()))
}

const checkedAt = new Map<string, number>()
/** Since then someone else is signed in, so what a status line said before is about another account. */
const signedAt = new Map<string, number>()
export async function refreshAccount(id = current.value): Promise<void> {
  checkedAt.set(id, Date.now())
  const k = hold(id)
  const before = k.account
  const next = await window.api.account(id).catch(() => null)
  // No clear answer: keep what was known.
  if (!next) return
  k.account = next
  if (next.email === before?.email) return
  // Figures of another account don't apply to this one.
  k.asked = { at: 0, limits: [] }
  if (before?.email) signedAt.set(id, Date.now())
  void refreshUsage(0, id)
  if (before) void refreshModels(id)
}
/** For a list of all of them. */
export function refreshOthers(): void {
  for (const { id } of accounts.value.list) {
    if (id === current.value) continue
    if (!accountOf(id)?.signedIn) void refreshAccount(id)
    else void refreshUsage(60000, id)
  }
}

/** The browser signs in with whoever is on claude.ai there, and that is easily the first account again. */
export function twinOf(id: string): Profile | undefined {
  const a = accountOf(id)
  return a?.signedIn && a.email ? accounts.value.list.find((p) => { const b = accountOf(p.id); return p.id !== id && b?.signedIn && b.email === a.email && b.org === a.org }) : undefined
}

/** guide: the setup guide shows it, and says itself how it went. */
export function signIn(console = false, guide = false, id = current.value): void {
  login(console, (ok, pane) => {
    void refreshAccount(id).then(() => {
      const a = accountOf(id)
      if (!ok || !a?.signedIn) return
      closePane(pane)
      if (guide) return
      const who = a.email || planOf(a)
      const twin = twinOf(id)
      if (twin) toast(`${who} is the account you have as ${twin.name} already. Switch to the other one on claude.ai, then sign in again.`, { label: 'Sign in again', run: () => signIn(console, false, id) })
      else if (!several.value) toast(`Signed in as ${who}.`)
      else toast(`${profileOf(id)?.name} is signed in as ${who}.`, { label: 'Start a chat', run: () => { if (project.value) openFolder(project.value); pickAccount(id) } })
    })
  }, guide, id)
}

export async function signOut(id = current.value): Promise<void> {
  try {
    const k = hold(id)
    k.account = await window.api.signOut(id)
    k.asked = { at: 0, limits: [] }
    signedAt.set(id, Date.now())
    toast(several.value ? `${profileOf(id)?.name} is signed out.` : 'Signed out of Claude Code.')
  } catch (e) {
    fail(e)
  }
}

export function startAccount(): void {
  // Who each of them is, also for one that comes to the list later. The first one is there from the start.
  void refreshAccount('')
  watch(accounts, ({ list }, before) => {
    for (const { id } of list) if (!before.list.some((p) => p.id === id)) void refreshAccount(id)
  })
  void loadAccounts()
  startModels()
  watch(current, (id) => {
    if (accountOf(id)) void refreshUsage(4 * 60000, id)
    else void refreshAccount(id)
  })
  const take = (next: SessionStats[]): void => { all.value = next.map((s) => (s.at < (signedAt.get(s.account ?? '') ?? 0) ? { ...s, limits: [] } : s)) }
  void window.api.stats().then(take, () => {})
  window.api.onStats(take)
  window.api.onAccount((id) => void refreshAccount(id))
  // Another window asked, so this one doesn't have to.
  window.api.onUsage((id, next) => {
    const k = hold(id)
    if (k.account?.method !== 'claude.ai' || !next.limits.length) return
    k.asked = next
    k.failed = false
    now.value = Date.now()
    askedAt.set(id, now.value)
  })
  setInterval(() => (now.value = Date.now()), 30000)
  // An answer of Claude used some of the plan. Work in other windows does too, so also look now and then.
  watch(() => state.sessions.filter((s) => s.status === 'busy').length, (n, before) => { if (n < before) refreshSoon() })
  setInterval(() => { if (!document.hidden) void refreshUsage(4 * 60000) }, 60000)
  addEventListener('focus', () => {
    if (Date.now() - (checkedAt.get(current.value) ?? 0) > 60000) void refreshAccount()
    void refreshUsage(60000)
  })
}
