import { computed, reactive, ref } from 'vue'
import { mergeLimits, type Account, type Limit, type SessionStats } from '../../shared/usage'
import { refreshModels, startModels } from './models'
import { closePane, fail, login, selected, toast } from './store'

export const account = ref<Account | null>(null)
export const now = ref(Date.now())
const asked = ref<{ at: number; limits: Limit[] }>({ at: 0, limits: [] })
const all = ref<SessionStats[]>([])
export const usage = reactive({ loading: false })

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

export async function refreshUsage(): Promise<void> {
  if (usage.loading || account.value?.method !== 'claude.ai') return
  usage.loading = true
  try {
    asked.value = await window.api.usage()
  } catch { /* Keep the last figures. */ } finally {
    usage.loading = false
    now.value = Date.now()
  }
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

export function signIn(console = false): void {
  login(console, (ok, id) => {
    void refreshAccount().then(() => {
      if (!ok || !account.value?.signedIn) return
      closePane(id)
      toast(`Signed in as ${account.value.email || planName.value}.`)
    })
  })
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
  setInterval(() => (now.value = Date.now()), 30000)
  // Asking takes a few seconds of work, so not often. Running agents report their own figures in between.
  setInterval(() => { if (!document.hidden) void refreshUsage() }, 10 * 60000)
  addEventListener('focus', () => { if (Date.now() - checkedAt > 60000) void refreshAccount() })
}
