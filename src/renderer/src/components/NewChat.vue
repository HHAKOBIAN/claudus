<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Template } from '../../../shared/extensions'
import { EFFORTS, MODELS, type PastChat } from '../../../shared/types'
import { account } from '../account'
import { canRemote, composer, draft, moveChat, options, pick } from '../chat'
import { running } from '../settings'
import { REMOTE } from '../words'
import { openPast, pickFolder, projectOf, state } from '../store'
import Composer from './Composer.vue'
import Icon from './Icon.vue'
import Menu from './Menu.vue'

const base = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p
const cap = (t: string): string => t[0].toUpperCase() + t.slice(1)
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

const MODES = [
  { key: '', name: 'Default mode', about: 'What your Claude Code is set to' },
  { key: 'manual', name: 'Manual', about: 'Asks before edits and most commands' },
  { key: 'acceptEdits', name: 'Accept edits', about: 'Edits files, asks before most commands' },
  { key: 'plan', name: 'Plan', about: 'Writes a plan and waits for your OK' },
  { key: 'auto', name: 'Auto', about: 'A second model reviews actions instead of asking you' }
]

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
function day(at: number): string {
  const d = new Date(at)
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000)
  return days <= 0 ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : days === 1 ? 'Yesterday' : d.toLocaleDateString([], { day: 'numeric', month: 'short' })
}
</script>

<template>
  <div class="new">
    <div class="scroll"><div class="in">
      <h2>New chat in {{ base(state.folder ?? '') }}</h2>
      <div v-if="!draft.text" class="from" role="group" aria-label="Start from"><button v-for="t in templates" :key="t.from + t.title" type="button" class="btn" :title="[t.about, t.from && `From ${t.from}`].filter(Boolean).join('. ')" @click="fill(t)">{{ t.title }}</button></div>
      <section v-if="earlier.length" aria-label="Earlier chats">
        <header><h3>Earlier chats</h3><input v-if="earlier.length > 6" v-model="find" type="text" placeholder="Find a chat" aria-label="Find a chat" /></header>
        <button v-for="p in shown" :key="p.sessionId" class="past" :title="p.cwd" @click="openPast(p)"><span class="ellipsis">{{ p.title }}</span><span class="dim">{{ day(p.at) }}</span></button>
        <p v-if="find && !found.length" class="dim none">No chat with this name.</p>
        <button v-if="!find && !more && earlier.length > 6" class="dim all" @click="more = true">Show all {{ earlier.length }}</button>
      </section>
    </div></div>
    <Composer />
    <div v-if="!account || account.signedIn" class="opts">
      <Menu label="Folder" up>
        <template #button><span class="fact"><Icon name="files" />{{ base(state.folder ?? '') }}<Icon name="down" /></span></template>
        <template #default="{ close }">
          <div class="places"><button v-for="p in places" :key="p" class="entry" @click="close(), moveChat(p)"><Icon v-if="p === state.folder" name="check" /><span v-else class="none" /><strong>{{ base(p) }}</strong><small class="ellipsis">{{ p }}</small></button></div>
          <hr /><button class="entry" @click="close(), pickFolder()"><Icon name="plus" /><strong>Open another folder…</strong></button>
        </template>
      </Menu>
      <Menu label="Model and effort" up>
        <template #button><span class="fact">{{ options.model ? cap(options.model) : 'Default model' }}<span v-if="options.effort" class="dim">{{ options.effort }}</span><Icon name="down" /></span></template>
        <template #default="{ close }">
          <button v-for="m in MODELS" :key="m" class="entry" @click="close(), pick({ model: m })"><Icon v-if="options.model === m" name="check" /><span v-else class="none" /><strong>{{ m ? cap(m) : 'Default model' }}</strong></button>
          <hr /><p class="dim">Effort: how long Claude thinks</p>
          <div class="levels"><button v-for="e in EFFORTS" :key="e" class="btn" :class="{ primary: options.effort === e }" @click="pick({ effort: e })">{{ e ? cap(e) : 'Default' }}</button></div>
        </template>
      </Menu>
      <Menu label="When Claude asks you" up>
        <template #button><span class="fact">{{ MODES.find((m) => m.key === options.permissionMode)?.name }}<Icon name="down" /></span></template>
        <template #default="{ close }"><button v-for="m in MODES" :key="m.key" class="entry" @click="close(), pick({ permissionMode: m.key })"><Icon v-if="options.permissionMode === m.key" name="check" /><span v-else class="none" /><strong>{{ m.name }}</strong><small>{{ m.about }}</small></button></template>
      </Menu>
      <button v-if="canRemote" class="fact" :class="{ on: options.remote }" role="switch" :aria-checked="!!options.remote" aria-label="Remote control" :title="REMOTE" @click="pick({ remote: !options.remote })"><Icon name="remote" />Remote {{ options.remote ? 'on' : 'off' }}</button>
    </div>
  </div>
</template>

<style scoped>
.new { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.scroll { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; }
/* Close to the message, like the end of a conversation. */
.in { display: grid; gap: 14px; width: 100%; max-width: 860px; margin: auto auto 0; padding: 20px 20px 14px; }
h2 { font-size: 18px; font-weight: 600; color: var(--strong); }
h3 { color: var(--dim); font-size: 12px; }
.from { display: flex; flex-wrap: wrap; gap: 6px; }
section { order: -1; }
section header { display: flex; align-items: center; justify-content: space-between; min-height: 30px; padding: 0 0 2px; }
section input { width: 180px !important; height: 26px; }
.past { display: flex; justify-content: space-between; gap: 14px; width: calc(100% + 16px); margin: 0 -8px; padding: 5px 8px; border-radius: 7px; }
.past:hover { background: var(--hover); color: var(--strong); }
.past .dim { flex: none; font-size: 12px; line-height: 19px; }
.none, .all { padding: 5px 0; font-size: 12px; }
.all:hover { color: var(--text); }
.opts { display: flex; flex: none; flex-wrap: wrap; width: calc(100% - 16px); max-width: 844px; margin: -4px auto 6px; }
.fact { display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 7px; border-radius: 7px; font-size: 12px; white-space: nowrap; color: var(--dim); }
.fact:hover { background: var(--hover); color: var(--text); }
.fact svg { width: 12px; }
.fact.on svg { color: var(--green); }
.places { max-height: 300px; overflow-y: auto; }
.levels { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px 8px 6px; }
.levels .btn { padding: 0 8px; height: 26px; font-size: 12px; }
</style>
