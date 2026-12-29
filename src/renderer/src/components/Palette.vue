<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { COMMANDS } from '../../../shared/commands'
import { rank } from '../../../shared/fuzzy'
import { bucketOf } from '../../../shared/sessions'
import { newChat } from '../chat'
import { canSend, runCommand } from '../commands'
import { openFile } from '../docs'
import { openBranches, openCommit, perform, push, run as git } from '../git'
import { toConversation } from '../mention'
import { labelOf, start, taskList } from '../run'
import { change, running, settings, themeChoices } from '../settings'
import { checkRepo, endChat, needsYou, nextWaiting, project as current, reviewChanges, root, selected, state, toast, toggleTerminal } from '../store'
import { checkUpdates, update } from '../updates'
import { openProject, openWindow } from '../windows'

interface Item { title: string; about: string; group: string; code?: boolean; tag?: string; off?: boolean; run: () => unknown }
const mode = state.overlay === 'files' ? 'files' : 'commands'
const dialog = ref<HTMLDialogElement>()
const listEl = ref<HTMLElement>()
const query = ref('')
const at = ref(0)
const files = ref<string[]>([])
const own = ref<Item[]>([])

const go = (o: typeof state.overlay) => (): void => void (state.overlay = o)

const app = computed<Item[]>(() => {
  const list: [string, string, () => unknown, boolean?][] = [
    ['New chat', 'Start with an empty message', () => newChat()],
    ['Go to file', 'Open a file of this folder', go('files'), !!root.value],
    ['Open folder', 'Choose a project, here or in a new window', openProject],
    ['New window', 'For another project', () => openWindow()],
    ['Open this project in a new window', 'With its agents and files', () => openWindow(current.value!), !!current.value],
    [state.only ? 'Show the agents of all projects' : 'Show only the agents of this project', 'In the list of this window', () => (state.only = !state.only), !!current.value],
    ['Next agent that needs you', `${needsYou.value.length} waiting`, nextWaiting, !!needsYou.value.length],
    ['Mark this chat as ended', 'The conversation is kept', () => endChat(selected.value!), !!selected.value && bucketOf(selected.value) === 'ready'],
    ['Review changes', `${state.git.changes.length} changed files`, reviewChanges, !!state.git.changes.length],
    ['Terminal', 'Show or hide the terminal of this folder', toggleTerminal, !!root.value],
    ['Extensions', 'Tools and skills for Claude, themes, panels', go('extensions')],
    ['Settings', 'Theme, text size, notifications', go('settings')],
    ['Check for updates', `Claudus ${update.current}`, checkUpdates],
    ['Help', 'How Claudus works, and shortcuts', go('help')]
  ]
  const themes = [{ key: 'system', name: 'same as the system' }, ...themeChoices.value.map((t) => ({ key: t.key, name: t.theme.name }))]
  return [
    ...list.filter(([, , , show]) => show !== false).map(([title, about, run]) => ({ title, about, run, group: 'Claudus' })),
    ...(query.value ? themes.filter((t) => t.key !== settings.theme).map((t) => ({ title: `Theme: ${t.name}`, about: 'Change the colors', group: 'Claudus', run: () => change({ theme: t.key }) })) : [])
  ]
})
const repo = computed<Item[]>(() => {
  const s = state.repo
  if (!s.isRepo) return []
  const changed = !!(s.staged || s.modified || s.untracked)
  const list: [string, string, () => unknown, boolean][] = [
    ['Commit…', 'Choose files and write a message', openCommit, changed && !s.unfinished],
    ['Push', s.ahead ? `Send ${s.ahead} to ${s.remote}` : `Send your commits to ${s.remote}`, push, !!s.remote && !s.detached],
    ['Pull', `Get what is new on ${s.remote}`, () => perform('pull'), !!s.upstream],
    ['Switch or create a branch…', `Now on ${s.branch || 'no branch'}`, openBranches, true],
    ['Check the remote', `Ask ${s.remote} for news. Changes nothing here`, checkRepo, !!s.remote],
    ['Set changes aside', 'Keeps them in a stash until you bring them back', () => git({ do: 'stash' }, 'Your changes are set aside.'), changed && !s.unfinished],
    ['Bring back changes', s.stash, () => perform('unstash'), !!s.stashes && !s.unfinished],
    ['Take back the last commit', 'Its changes stay, uncommitted', () => git({ do: 'undo' }, 'The commit is taken back. Its changes are still here.'), !s.empty && !s.unfinished]
  ]
  return list.filter(([, , , show]) => show).map(([title, about, run]) => ({ title: `Git: ${title}`, about, run, group: 'Git' }))
})
const project = computed<Item[]>(() => taskList.value.map((t) => ({ title: labelOf(t), about: t.command, group: 'Project', run: () => start(t) })))
const extra = computed<Item[]>(() =>
  running.value.flatMap((e) =>
    e.manifest.commands.map((c) => ({
      title: c.title, about: c.about || c.text, group: e.manifest.name, off: c.run !== 'new-agent' && !canSend.value,
      tag: c.run === 'new-agent' ? 'new chat' : c.run === 'type' ? 'add text' : undefined,
      run: () => runCommand(c)
    }))
  )
)
const claude = computed<Item[]>(() =>
  COMMANDS.map((c) => ({
    title: c.name, about: c.about, group: c.group, code: true, off: !canSend.value, tag: c.args ? 'add text' : undefined,
    run: () => toConversation(c.args ? `${c.name} ` : c.name, !c.args)
  }))
)
const all = computed<Item[]>(() => {
  if (mode === 'files') return files.value.map((p) => ({ title: p, about: '', group: '', run: () => openFile(p) }))
  const talk = [...extra.value, ...own.value.map((i) => ({ ...i, off: !canSend.value })), ...claude.value]
  const paths = query.value.trim().length > 1 && !query.value.startsWith('/') ? files.value.map((p) => ({ title: p, about: '', group: 'Files', run: () => openFile(p) })) : []
  return [...app.value, ...project.value, ...repo.value, ...talk, ...paths]
})

onMounted(async () => {
  dialog.value?.showModal()
  if (!root.value) return
  void window.api.gitFiles(root.value).then((f) => (files.value = f), () => {})
  if (mode === 'commands')
    own.value = (await window.api.projectCommands(root.value).catch(() => [])).map((c) => ({
      title: c.name, about: c.about, group: c.source === 'project' ? 'This project' : 'Your commands', code: true, run: () => toConversation(`${c.name} `, false)
    }))
})
const items = computed(() => rank(query.value.replace(/^\//, ''), all.value, (i) => `${i.title} ${i.about}`, 120))
/** Text after a command name is passed on, as in "/compact keep the API notes". */
const typed = computed(() => {
  const m = /^(\/\S+)\s+\S/.exec(query.value.trim())
  return mode === 'commands' && canSend.value && m && all.value.some((i) => i.title.split(' ')[0] === m[1]) ? query.value.trim() : ''
})
watch(query, () => (at.value = 0))
watch(at, () => nextTick(() => listEl.value?.querySelector('.on')?.scrollIntoView({ block: 'nearest' })))

const close = (): void => dialog.value?.close()
/** The window closes a moment later, and must not close the one a command just opened. */
const closed = (): void => { if (state.overlay === mode) state.overlay = null }
function run(item?: Item): void {
  if (item?.off) return toast('Open an agent first. This goes to the conversation on screen.')
  if (!item && !typed.value) return
  const text = typed.value
  state.overlay = null
  if (text) void toConversation(text, true)
  else void item!.run()
}
function key(e: KeyboardEvent): void {
  const n = items.value.length
  if (e.key === 'ArrowDown') at.value = n ? (at.value + 1) % n : 0
  else if (e.key === 'ArrowUp') at.value = n ? (at.value + n - 1) % n : 0
  else if (e.key === 'Enter' && !e.isComposing) run(typed.value ? undefined : items.value[at.value])
  else return
  e.preventDefault()
}
</script>

<template>
  <dialog ref="dialog" class="palette" :aria-label="mode === 'files' ? 'Go to file' : 'Run a command'" @close="closed" @mousedown.self="close">
    <input v-model="query" type="text" autofocus spellcheck="false" :placeholder="mode === 'files' ? 'Go to file' : 'Run a command, open a file, change a setting'" @keydown="key" />
    <div ref="listEl" class="list">
      <button v-if="typed" class="item on" @click="run()"><span class="t mono">{{ typed }}</span><span class="dim">Send as typed</span></button>
      <template v-for="(i, n) in items" v-else :key="i.group + i.title">
        <h3 v-if="mode === 'commands' && !query && i.group !== items[n - 1]?.group">{{ i.group }}<span v-if="i.off"> · open an agent first</span></h3>
        <button class="item" :class="{ on: n === at, off: i.off, wide: !i.about }" @click="run(i)" @mousemove="at = n">
          <span class="t ellipsis" :class="{ mono: i.code || !i.about }">{{ i.title }}</span><span v-if="i.about" class="ellipsis dim">{{ i.about }}</span>
          <span v-if="i.tag" class="tag">{{ i.tag }}</span>
        </button>
      </template>
      <p v-if="!items.length && !typed" class="dim none">{{ mode === 'files' ? 'No matching file.' : 'Nothing found.' }}</p>
    </div>
  </dialog>
</template>

<style scoped>
.palette { width: min(680px, 90vw); margin-top: 12vh; margin-bottom: auto; }
.palette[open] { display: flex; flex-direction: column; max-height: 62vh; }
input { border: 0 !important; background: none !important; padding: 14px 16px !important; font-size: 15px; outline: none; border-bottom: 1px solid var(--line) !important; border-radius: 0 !important; }
.list { overflow-y: auto; padding: 6px; }
h3 { padding: 10px 10px 4px; font-size: 12px; color: var(--dim); }
.item { display: grid; grid-template-columns: 210px minmax(0, 1fr) auto; align-items: center; gap: 14px; width: 100%; min-height: 31px; padding: 4px 10px; border-radius: 7px; }
.item.wide { grid-template-columns: minmax(0, 1fr); }
.item.on { background: var(--active); }
.item.off { opacity: .5; }
.t { color: var(--strong); }
.t.mono { font-size: 12.5px; }
.item > .mono:first-child:not(.ellipsis) { grid-column: 1 / 3; overflow-wrap: anywhere; }
.tag { font-size: 11px; color: var(--dim); }
.none { padding: 14px 10px; }
</style>
