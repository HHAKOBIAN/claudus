import { computed, ref, shallowRef } from 'vue'
import { FIRST, type Accounts, type Profile } from '../../shared/accounts'
import { projectOf } from '../../shared/sessions'
import { activePane, fail, selected, state, toast } from './store'

/** The person's Claude accounts. Most people have one, and then nothing in the window speaks of accounts. */
export const accounts = shallowRef<Accounts>({ list: [FIRST], used: {} })
export const several = computed(() => accounts.value.list.length > 1)
export const profileOf = (id = ''): Profile | undefined => accounts.value.list.find((p) => p.id === id)

/** For the next new chat only. Without it, a project goes on with the account it had last. */
const picked = ref<string>()
export const pickAccount = (id?: string): void => void (picked.value = id)

/** The account of what is on screen: of the chat, or of the one that would start. */
export const current = computed(() => {
  const req = state.activeExtra ? activePane.value?.req : undefined
  const id = req && 'account' in req ? req.account : selected.value ? selected.value.account : picked.value ?? accounts.value.used[projectOf(state.folder ?? '')]
  return profileOf(id)?.id ?? ''
})
export const currentName = computed(() => profileOf(current.value)?.name ?? '')

/** What to write next to a chat. The first account is the usual one, so only the others are named. */
export const tagOf = (id = ''): string => (id && several.value ? profileOf(id)?.name ?? '' : '')

export async function rename(id: string, name: string): Promise<boolean> {
  return window.api.accountRename(id, name).then(() => true, (e) => (fail(e), false))
}
export async function forget(id: string): Promise<void> {
  const p = profileOf(id)
  if (!p) return
  await window.api.accountForget(id).then(() => {
    if (picked.value === id) picked.value = undefined
    if ((state.past?.account ?? '') === id) state.past = null
    toast(`${p.name} is off the list. Its chats and its sign-in stay in ${shortDir(p.dir)}.`)
  }, fail)
}
/** "~/.claude-work", as people write it. */
export const shortDir = (dir: string): string => `~/${dir.split(/[\\/]/).pop()}`

export async function loadAccounts(): Promise<void> {
  accounts.value = await window.api.accounts().catch(() => accounts.value)
}
window.api.onAccounts((all) => void (accounts.value = all))
