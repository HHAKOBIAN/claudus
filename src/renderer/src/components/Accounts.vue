<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { NAME_LENGTH, type Profile } from '../../../shared/accounts'
import { accountOf, planOf, refreshOthers, signIn, twinOf } from '../account'
import { accounts, forget, rename, several, shortDir } from '../accounts'
import { fail, toast } from '../store'
import Icon from './Icon.vue'
import Menu from './Menu.vue'

/** The page of the settings about the person's Claude accounts. done: the sign-in goes on behind this window. */
const emit = defineEmits<{ done: [] }>()

const look = ref<{ found: { id: string; dir: string }[]; instructions: boolean }>({ found: [], instructions: false })
/** What the first account got from the list of Claudus. undefined: Claude Code has not answered yet. */
const has = ref<number>()
onMounted(async () => {
  refreshOthers()
  look.value = await window.api.accountsLook().catch(() => look.value)
  has.value = await window.api.tools('', '').then((t) => t.added.filter((a) => a.from === 'claudus' && a.on).length, () => 0)
})

const about = (p: Profile): string => {
  const a = accountOf(p.id)
  // With one account, its e-mail address is the name above this.
  return [a && !a.signedIn && 'Not signed in', several.value && a?.email, a?.email || several.value ? planOf(a) : '', p.dir ? shortDir(p.dir) : 'Used by your terminal and editor too'].filter(Boolean).join(' · ')
}
/** The name someone is typing. Kept here, as news about an account draws this page again and would put the old one back. */
const typed = shallowRef<{ id: string; text: string }>()
async function name(p: Profile): Promise<void> {
  const t = typed.value
  if (t?.id !== p.id) return
  if (t.text.trim() !== p.name) await rename(p.id, t.text)
  if (typed.value === t) typed.value = undefined
}
function enter(id: string, console = false): void {
  emit('done')
  signIn(console, false, id)
}
async function takeOff(p: Profile): Promise<void> {
  await forget(p.id)
  look.value = await window.api.accountsLook().catch(() => look.value)
}

// ---- One more ----
const wanted = ref('')
const instructions = ref(true)
const tools = ref(true)
const busy = ref('')
/** Not before it is known what can be shared. Otherwise the tools would be left out, and nobody would notice. */
const ready = computed(() => !!wanted.value.trim() && !busy.value && has.value !== undefined)
async function add(): Promise<void> {
  if (!ready.value) return
  busy.value = 'Adding…'
  try {
    const id = await window.api.accountAdd(wanted.value, look.value.instructions && instructions.value)
    if (has.value && tools.value) {
      busy.value = 'Adding your tools…'
      await window.api.toolsCopy('', id).catch((e) => toast(`Not all tools could be added. You can do that in Extensions. ${e instanceof Error ? e.message : ''}`.trim()))
    }
    enter(id)
  } catch (e) {
    fail(e)
  } finally {
    busy.value = ''
  }
}
async function take(id: string): Promise<void> {
  try {
    await window.api.accountUse(id)
    look.value = await window.api.accountsLook()
  } catch (e) {
    fail(e)
  }
}
</script>

<template>
  <h3>Your Claude accounts</h3>
  <p class="dim">Each one has its own sign-in, limits, chats and tools. You choose one when you start a chat, and the chat stays with it.</p>
  <ul>
    <li v-for="p in accounts.list" :key="p.id">
      <Icon name="user" />
      <div class="grow">
        <input v-if="several" class="name" type="text" spellcheck="false" :value="typed?.id === p.id ? typed.text : p.name" :maxlength="NAME_LENGTH" :aria-label="`Name of the account ${p.name}`" title="Change the name" @input="typed = { id: p.id, text: ($event.target as HTMLInputElement).value }" @blur="name(p)" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()" />
        <strong v-else>{{ accountOf(p.id)?.email || planOf(accountOf(p.id)) || 'Claude Code' }}</strong>
        <span class="dim ellipsis" :title="p.dir || undefined">{{ about(p) }}</span>
        <span v-if="twinOf(p.id) && p.id" class="twin">This is the same account as {{ twinOf(p.id)!.name }}. Switch to the other one on claude.ai, then sign in again.</span>
      </div>
      <button v-if="accountOf(p.id)?.signedIn === false || (twinOf(p.id) && p.id)" class="btn primary" @click="enter(p.id)">Sign in</button>
      <Menu :label="`More for ${p.name}`">
        <template #button><span class="icon-btn"><Icon name="more" /></span></template>
        <template #default="{ close }">
          <button class="entry" @click="close(), enter(p.id)"><Icon name="user" /><strong>Sign in with another account</strong><small>In place of the one it has now</small></button>
          <button class="entry" @click="close(), enter(p.id, true)"><span class="none" /><strong>Use an API account</strong><small>Sign in with Anthropic Console and pay for what you use</small></button>
          <button v-if="p.id" class="entry" @click="close(), takeOff(p)"><Icon name="close" /><strong>Take it off the list</strong><small>Its chats and its sign-in stay in {{ shortDir(p.dir) }}</small></button>
        </template>
      </Menu>
    </li>
    <li v-for="f in look.found" :key="f.id">
      <Icon name="files" /><div class="grow"><strong>{{ shortDir(f.dir) }}</strong><span class="dim">An account that is on this computer already</span></div><button class="btn" @click="take(f.id)">Use it</button>
    </li>
  </ul>

  <h3 class="part">Add an account</h3>
  <form @submit.prevent="add">
    <input v-model="wanted" type="text" spellcheck="false" :maxlength="NAME_LENGTH" placeholder="A name for it, such as Work" aria-label="Name of the new account" />
    <label v-if="look.instructions"><input v-model="instructions" type="checkbox" /><span>Follow my instructions there too <span class="dim">Your CLAUDE.md and rules for all projects. A change counts for both accounts.</span></span></label>
    <p v-if="has === undefined" class="dim" role="status">Looking at the tools you have…</p>
    <label v-else-if="has"><input v-model="tools" type="checkbox" /><span>Add the same tools and skills <span class="dim">{{ has === 1 ? 'The one' : `The ${has}` }} you have from Extensions.</span></span></label>
    <p class="dim">Claude Code then opens the sign-in in your browser. It takes the account that is open on claude.ai, so switch to the other one there first.</p>
    <button type="submit" class="btn primary" :disabled="!ready">{{ busy || 'Add and sign in' }}</button>
  </form>
  <p class="dim small">Your settings, own skills and MCP servers stay with the account they were made for. Claudus never changes the account by itself, also not when a limit is reached.</p>
</template>

<style scoped>
h3, strong { font-weight: 600; color: var(--strong); }
.part { margin-top: 20px; font-size: 14px; }
p { margin: 4px 0 0; }
ul { margin: 10px 0 0; }
li { display: flex; align-items: center; gap: 10px; min-height: 50px; padding: 6px 0; border-top: 1px solid var(--line); }
li > svg { flex: none; color: var(--dim); }
.grow { display: grid; flex: 1; min-width: 0; }
.grow .dim, .twin { font-size: 12px; }
.twin { color: var(--needs); }
/* It looks like text until someone wants to change it. */
.name { width: 220px; height: 22px; margin-left: -6px; padding: 0 5px; font-weight: 600; color: var(--strong); background: none; border-color: transparent; }
.name:hover, .name:focus { background: var(--control); border-color: var(--line); }
form { display: grid; gap: 9px; justify-items: start; margin-top: 8px; }
form > input { width: 280px; height: 32px; }
form label { display: flex; align-items: flex-start; gap: 8px; }
form label input { margin: 3px 0 0; }
.small { margin-top: 16px; font-size: 12px; }
</style>
