<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Template } from '../../../shared/extensions'
import { byValue, LEVELS } from '../../../shared/models'
import { projectOf } from '../../../shared/sessions'
import type { PastChat } from '../../../shared/types'
import { account, accountOf, limitsOf, planOf, refreshOthers } from '../account'
import { accounts, current, currentName, pickAccount, several, tagOf } from '../accounts'
import { act } from '../actions'
import { day } from '../archive'
import { canRemote, composer, draft, moveChat, options, pick } from '../chat'
import { models } from '../models'
import { tip } from '../keys'
import { running } from '../settings'
import { MODES, REMOTE } from '../words'
import { openPast, openSettings, pickFolder, state } from '../store'
import Composer from './Composer.vue'
import Icon from './Icon.vue'
import Menu from './Menu.vue'
import ModelMenu from './ModelMenu.vue'

const base = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p
const model = computed(() => byValue(models.value, options.value.model))
const places = computed(() => [...new Set([state.folder, ...state.folders, ...state.sessions.map((s) => projectOf(s.cwd))].filter((p): p is string => !!p))])

const OWN: Pick<Template, 'title' | 'prompt' | 'permissionMode'>[] = [
  { title: 'Fix a bug', prompt: 'Fix this bug. First find out why it happens, then fix it and check that it is gone.\n\nThe bug: ', permissionMode: '' },
  { title: 'Add something', prompt: 'Add this to the project, in the style of the code that is already there: ', permissionMode: '' },
  { title: 'Write tests', prompt: 'Write tests for the parts of this project that are not tested yet and matter most. Run them.', permissionMode: '' },
  { title: 'Explain the project', prompt: 'Explain how this project works: what it does, its main parts, and where to start reading. Change nothing.', permissionMode: 'plan' }
]
const templates = computed(() => [...running.value.flatMap((e) => e.manifest.templates.map((t) => ({ ...t, from: e.manifest.name }))), ...OWN.map((t) => ({ about: '', model: '', effort: '', from: '', ...t }))])
function fill(t: Template): void {
  draft.value.text = t.prompt
  pick(Object.fromEntries((['model', 'effort', 'permissionMode'] as const).filter((k) => t[k]).map((k) => [k, t[k]])))
  composer.focus()
}

/** Who it is, and how much of its week is left to decide by. */
function about(id: string): string {
  const a = accountOf(id)
  if (!a?.signedIn) return 'Not signed in'
  const week = limitsOf(id).find((l) => l.key === 'week')
  return [a.email || planOf(a), week && `${Math.round(week.used)}% of the week used`].filter(Boolean).join(' · ')
}

// ---- Earlier chats ----
const past = ref<PastChat[]>([])
const loading = ref(false)
const find = ref('')
const more = ref(false)
watch(() => state.folder, async (at) => {
  past.value = []
  find.value = ''
  more.value = false
  if (!at) return
  loading.value = true
  const list = await window.api.pastChats(at).catch(() => [])
  if (state.folder !== at) return
  past.value = list
  loading.value = false
}, { immediate: true })
/** Those in the list of agents are one click away already. */
const earlier = computed(() => past.value.filter((p) => !state.sessions.some((s) => s.sessionId === p.sessionId)))
const found = computed(() => earlier.value.filter((p) => p.title.toLowerCase().includes(find.value.trim().toLowerCase())))
const shown = computed(() => (more.value || find.value ? found.value : found.value.slice(0, 6)))
</script>

<template>
  <div class="new">
    <div class="scroll"><div class="in">
      <h2>New chat in {{ base(state.folder ?? '') }}</h2>
      <div v-if="!draft.text" class="from" role="group" aria-label="Start from"><button v-for="t in templates" :key="t.from + t.title" type="button" class="btn" :title="[t.about, t.from && `From ${t.from}`].filter(Boolean).join('. ')" @click="fill(t)">{{ t.title }}</button></div>
      <section v-if="earlier.length" aria-label="Earlier chats">
        <header><h3>Earlier chats</h3><button class="btn quiet" :title="tip('Search in what was said, in all chats', 'search')" @click="act('search')"><Icon name="search" />Search in all chats</button><input v-if="earlier.length > 6" v-model="find" type="text" placeholder="Find a chat" aria-label="Find a chat" /></header>
        <button v-for="p in shown" :key="p.sessionId" class="past" :title="p.cwd" @click="openPast(p)"><span class="ellipsis">{{ p.title }}</span><span v-if="tagOf(p.account)" class="holder">{{ tagOf(p.account) }}</span><span class="dim">{{ day(p.at) }}</span></button>
        <p v-if="find && !found.length" class="dim none">No chat with this name.</p>
        <button v-if="!find && !more && earlier.length > 6" class="dim all" @click="more = true">Show all {{ earlier.length }}</button>
      </section>
    </div></div>
    <Composer />
    <div v-if="!account || account.signedIn || several" class="opts">
      <Menu label="Folder" up>
        <template #button><span class="fact"><Icon name="files" />{{ base(state.folder ?? '') }}<Icon name="down" /></span></template>
        <template #default="{ close }">
          <div class="places"><button v-for="p in places" :key="p" class="entry" @click="close(), moveChat(p)"><Icon v-if="p === state.folder" name="check" /><span v-else class="none" /><strong>{{ base(p) }}</strong><small class="ellipsis">{{ p }}</small></button></div>
          <hr /><button class="entry" @click="close(), pickFolder()"><Icon name="plus" /><strong>Open another folder…</strong></button>
        </template>
      </Menu>
      <Menu v-if="several" label="Account" :hint="tip('Account for this chat', 'account')" opens="who" up>
        <template #button><span class="fact"><Icon name="user" />{{ currentName }}<Icon name="down" /></span></template>
        <template #default="{ close }">
          <button v-for="p in accounts.list" :key="p.id" class="entry" @vue:mounted="refreshOthers" @click="close(), pickAccount(p.id)"><Icon v-if="p.id === current" name="check" /><span v-else class="none" /><strong>{{ p.name }}</strong><small>{{ about(p.id) }}</small></button>
          <hr /><button class="entry" @click="close(), openSettings('accounts')"><Icon name="settings" /><strong>Manage accounts…</strong></button>
        </template>
      </Menu>
      <ModelMenu up :name="model?.name || options.model || 'Default model'" :model="model" :usual="!options.model" :effort="options.effort" :levels="model ? model.efforts : LEVELS" :ultracode="!!options.ultracode" :can-ultracode="!!model?.ultracode" note="Only for this chat." @tune="pick" />
      <Menu label="When Claude asks you" :hint="tip('When Claude asks you', 'mode')" opens="mode" up>
        <template #button><span class="fact">{{ MODES.find((m) => m.key === options.permissionMode)?.name }}<Icon name="down" /></span></template>
        <template #default="{ close }"><button v-for="m in MODES" :key="m.key" class="entry" @click="close(), pick({ permissionMode: m.key })"><Icon v-if="options.permissionMode === m.key" name="check" /><span v-else class="none" /><strong>{{ m.name }}</strong><small>{{ m.about }}</small></button></template>
      </Menu>
      <button v-if="canRemote" class="fact" :class="{ on: options.remote }" role="switch" :aria-checked="!!options.remote" aria-label="Remote control" :title="tip(REMOTE, 'remote')" @click="pick({ remote: !options.remote })"><Icon name="remote" />Remote {{ options.remote ? 'on' : 'off' }}</button>
    </div>
  </div>
</template>

<style scoped>
.new { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.scroll { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; }
/* Close to the message, like the end of a conversation. */
.in { display: grid; gap: 14px; width: 100%; max-width: 860px; margin: auto auto 0; padding: 20px 20px 14px; }
h2 { font-size: 18px; font-weight: 600; color: var(--strong); }
h3 { flex: 1; color: var(--dim); font-size: 12px; }
header .btn { height: 26px; font-size: 12px; }
header .btn:last-child { margin-right: -9px; }
.from { display: flex; flex-wrap: wrap; gap: 6px; }
section { order: -1; }
section header { display: flex; align-items: center; gap: 8px; min-height: 30px; padding: 0 0 2px; }
section input { width: 180px !important; height: 26px; }
.past { display: flex; justify-content: space-between; gap: 14px; width: calc(100% + 16px); margin: 0 -8px; padding: 5px 8px; border-radius: 7px; }
.past:hover { background: var(--hover); color: var(--strong); }
.past .holder { margin-left: auto; }
.past .dim { flex: none; font-size: 12px; line-height: 19px; }
.none, .all { padding: 5px 0; font-size: 12px; }
.all:hover { color: var(--text); }
.opts { color: var(--dim); display: flex; flex: none; flex-wrap: wrap; width: calc(100% - 16px); max-width: 844px; margin: -4px auto 6px; }
.opts :deep(.fact:hover) { color: var(--text); }
.places { max-height: 300px; overflow-y: auto; }
</style>
