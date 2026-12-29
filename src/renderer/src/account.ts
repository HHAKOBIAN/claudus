import { computed, reactive, ref, watch } from 'vue'
import { mergeLimits, type Account, type Limit, type SessionStats } from '../../shared/usage'
import { refreshModels, startModels } from './models'
import { closePane, fail, login, selected, state, toast } from './store'

export const account = ref<Account | null>(null)
export const now = ref(Date.now())
const asked = ref<{ at: number; limits: Limit[] }>({ at: 0, limits: [] })
const all = ref<SessionStats[]>([])
export const usage = reactive({ loading: false, failed: false })
/** When Claude Code was asked last. The figures of its status line are not as exact. */
export const usageAt = computed(() => asked.value.at)

export const limits = computed(() => (account.value?.signedIn ? mergeLimits(asked.value, all.value, now.value) : []))
export const stats = computed(() => all.value.find((s) => s.sessionId === selected.value?.sessionId) ?? null)
export const version = computed(() => [...all.value].sort((a, b) => b.at - a.at)[0]?.version ?? '')

/** Someone else provides Claude (Amazon Bedrock, a gateway…), so there is no Claude login to change here. */
export const external = computed(() => account.value?.method === 'third_party')
export const planName = computed(() => {
  const a = account.value
  if (!a?.signedIn) return ''
  if (a.plan) return a.plan[0].toUpperCase() + a.plan.slice(1)
  return a.method.startsWith('api_key') ? 'API key' : external.value ? 'Provider' : 'Signed in'
})

/** age: only when the last answer is older than this. */
export async function refreshUsage(age = 0): Promise<void> {
  if (usage.loading || account.value?.method !== 'claude.ai' || Date.now() - askedAt < age) return
  usage.loading = true
  askedAt = Date.now()
  clearTimeout(soon)
  soon = undefined
  const who = account.value.email
  try {
    const next = await window.api.usage()
    if (account.value?.email !== who) return
    // Without figures, Claude Code could not reach its server. The last ones are still better than none.
    usage.failed = !next.limits.length && !!asked.value.limits.length
    if (!usage.failed) asked.value = next
  } catch {
    usage.failed = true
  } finally {
    usage.loading = false
    now.value = Date.now()
  }
}
let askedAt = 0
let soon: ReturnType<typeof setTimeout> | undefined
/** Asking starts Claude Code for a few seconds, so once a minute is enough. The last change is never missed. */
function refreshSoon(): void {
  if (document.hidden) return
  soon ??= setTimeout(() => { soon = undefined; void refreshUsage() }, Math.max(1500, askedAt + 60000 - Date.now()))
}

let checkedAt = 0
export async function refreshAccount(): Promise<void> {
  checkedAt = Date.now()
  const before = account.value?.email
  const next = await window.api.account().catch(() => null)
  // No clear answer: keep what was known.
  if (!next) return
  account.value = next
  if (account.value?.email !== before) {
    // Figures of another account don't apply to this one.
    asked.value = { at: 0, limits: [] }
    if (before) signedAt = Date.now()
    void refreshUsage()
    if (known) void refreshModels()
    known = true
  }
}
let signedAt = 0
let known = false

/** guide: the setup guide shows it, and says itself how it went. */
export function signIn(console = false, guide = false): void {
  login(console, (ok, id) => {
    void refreshAccount().then(() => {
      if (!ok || !account.value?.signedIn) return
      closePane(id)
      if (!guide) toast(`Signed in as ${account.value.email || planName.value}.`)
    })
  }, guide)
}

export async function signOut(): Promise<void> {
  try {
    account.value = await window.api.signOut()
    asked.value = { at: 0, limits: [] }
    signedAt = Date.now()
    toast('Signed out of Claude Code.')
  } catch (e) {
    fail(e)
  }
}

export function startAccount(): void {
  void refreshAccount()
  startModels()
  const take = (next: SessionStats[]): void => { all.value = next.map((s) => (s.at < signedAt ? { ...s, limits: [] } : s)) }
  void window.api.stats().then(take, () => {})
  window.api.onStats(take)
  window.api.onAccount(() => void refreshAccount())
  // Another window asked, so this one doesn't have to.
  window.api.onUsage((next) => {
    if (account.value?.method !== 'claude.ai' || !next.limits.length) return
    asked.value = next
    askedAt = now.value = Date.now()
    usage.failed = false
  })
  setInterval(() => (now.value = Date.now()), 30000)
  // An answer of Claude used some of the plan. Work in other windows does too, so also look now and then.
  watch(() => state.sessions.filter((s) => s.status === 'busy').length, (n, before) => { if (n < before) refreshSoon() })
  setInterval(() => { if (!document.hidden) void refreshUsage(4 * 60000) }, 60000)
  addEventListener('focus', () => {
    if (Date.now() - checkedAt > 60000) void refreshAccount()
    void refreshUsage(60000)
  })
}
