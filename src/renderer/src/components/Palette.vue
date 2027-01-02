<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { COMMANDS } from '../../../shared/commands'
import { rank } from '../../../shared/fuzzy'
import { bucketOf, displayName, keyOf, projectOf } from '../../../shared/sessions'
import type { Shortcut } from '../../../shared/shortcuts'
import { accounts, current as who, several } from '../accounts'
import { act } from '../actions'
import { breaks } from '../breaks'
import { newChat } from '../chat'
import { canSend, runCommand } from '../commands'
import { openFile } from '../docs'
import { openBranches, openCommit, perform, push, run as git } from '../git'
import { keyText, shortcuts } from '../keys'
import { toConversation } from '../mention'
import { labelOf, start, taskList } from '../run'
import { change, extensions, running, settings, themeChoices } from '../settings'
import { answers, checkRepo, listed, needsYou, openExtension, openSettings, project as current, root, select, selected, state, toast, type SettingsTab } from '../store'
import { update } from '../updates'
import { openWindow } from '../windows'

/** id: what its shortcut belongs to. */
interface Item { id?: string; title: string; about: string; group: string; code?: boolean; tag?: string; off?: boolean; run: () => unknown }
const mode = state.overlay === 'files' ? 'files' : 'commands'
const dialog = ref<HTMLDialogElement>()
const listEl = ref<HTMLElement>()
const query = ref('')
const at = ref(0)
const files = ref<string[]>([])
const own = ref<Item[]>([])

/** The ones that only mean something with the keyboard, or that are this window. */
const KEYS_ONLY = new Set(['chat', 'commands', 'next-part', 'previous-part', 'next-tab', 'previous-tab', 'files'])
const PAGES: [SettingsTab, string, string][] = [
  ['general', 'General', 'Notifications, breaks, browser for links, windows and projects'], ['look', 'Look', 'Theme, text size, where files open'],
  ['code', 'Code', 'Format, problems, brackets, who changed a line'],
  ['chat', 'Chat', 'What the chat shows, what Enter does'], ['accounts', 'Accounts', 'Add, rename and sign in to Claude accounts'], ['start', 'New chats', 'Model, effort, permissions, questions, subagents, remote control'],
  ['shortcuts', 'Shortcuts', 'Change the keys of anything'], ['video', 'Videos', 'What is said in your videos'], ['updates', 'Updates', `Claudus ${update.current}`]
]
const app = computed<Item[]>(() => {
  const list: [id: string, string, string, show?: boolean][] = [
    ['new-chat', 'New chat', 'Start with an empty message'],
    ['go-to-file', 'Go to file', 'Open a file of this folder', !!root.value],
    ['open-folder', 'Open folder', 'Choose a project, here or in a new window'],
    ['new-window', 'New window', 'For another project'],
    ['web-tab', 'Open a web page', 'In a tab next to the chat, such as the server of this project'],
    ['', 'Open this project in a new window', 'With its agents and files', !!current.value],
    ['scope', state.only ? 'Show the agents of all projects' : 'Show only the agents of this project', 'In the list of this window', !!current.value],
    ['search', 'Search in all chats', 'Find what was said, in any project'],
    ['spend', 'See what each chat used', 'By chat, subagent and model'],
    ['next', 'Next agent that needs you', [needsYou.value.length && `${needsYou.value.length} waiting`, answers.value.length && `${answers.value.length} with a new answer`].filter(Boolean).join(', '), needsYou.value.length + answers.value.length > 0],
    ['end-chat', 'Mark this chat as ended', 'The conversation is kept', !!selected.value && bucketOf(selected.value) === 'ready'],
    ['changes', 'Review changes', state.git.changes.length || !state.git.committed ? `${state.git.changes.length} changed files` : `${state.git.committed.files} committed files`, !!state.git.changes.length || !!state.git.committed],
    ['large', state.large ? 'Make the panel small again' : 'Make the panel large', 'Over the chat, until you open something there', state.showFiles && state.sideTab.startsWith('ext:')],
    ['terminal', 'Terminal', 'Show or hide the terminal of this folder', !!root.value],
    ['extensions', 'Extensions', 'Tools and skills for Claude, themes, panels'],
    ['services', 'Connect a service', 'Gmail, Google Calendar, Stripe, Notion and others'],
    ['settings', 'Settings', 'Theme, text size, shortcuts, notifications'],
    ['break', breaks.value.on ? 'End the break' : 'Take a break', breaks.value.on?.title ?? 'With something to do that fits the time of the day'],
    ['updates', 'Check for updates', `Claudus ${update.current}`],
    ['help', 'Help', 'How Claudus works']
  ]
  const themes = [{ key: 'system', name: 'like the system' }, { key: 'project', name: 'like the project' }, ...themeChoices.value.map((t) => ({ key: t.key, name: t.theme.name }))]
  const above = list.map(([id]) => id)
  const typing = !!query.value.trim()
  return [
    ...list.filter(([, , , show]) => show !== false).map(([id, title, about]) => ({ id, title, about, group: 'Claudus', run: () => (id ? act(id) : openWindow(current.value!)) })),
    ...(typing ? [
      ...(several.value ? accounts.value.list.map((p) => ({ title: `New chat with ${p.name}`, about: 'One of your Claude accounts', group: 'Claudus', run: () => newChat({ account: p.id }) })) : []),
      ...others(shortcuts.value.filter((s) => !above.includes(s.id) && !KEYS_ONLY.has(s.id) && !/^(claude:|ext:.*:(command|theme):|git-)/.test(s.id))),
      ...PAGES.map(([tab, name, about]) => ({ title: `Settings: ${name}`, about, group: 'Claudus', run: () => openSettings(tab) })),
      ...extensions.value.map((e) => ({ title: `Manage ${e.manifest?.name ?? e.id}`, about: 'Its settings, what it added, and off', group: 'Claudus', run: () => openExtension(e.id) })),
      ...themes.filter((t) => t.key !== settings.theme).map((t) => ({ id: `ext:${t.key.replace('/', ':theme:')}`, title: `Theme: ${t.name}`, about: 'Change the colors', group: 'Claudus', run: () => change({ theme: t.key }) }))
    ] : [])
  ]
})
/** Everything else that can have a shortcut. */
const others = (all: Shortcut[]): Item[] => all.map((s) => ({ id: s.id, title: s.name, about: s.group, group: s.group, run: () => act(s.id) }))
const chats = computed<Item[]>(() => (query.value.trim() ? listed.value.map((s) => ({ title: displayName(s), about: `Chat in ${projectOf(s.cwd).split(/[\\/]/).pop()}`, group: 'Chats', run: () => select(keyOf(s)) })) : []))
const repo = computed<Item[]>(() => {
  const s = state.repo
  if (!s.isRepo) return []
  const changed = !!(s.staged || s.modified || s.untracked)
  const list: [string, string, () => unknown, boolean, id?: string][] = [
    ['Commit…', 'Choose files and write a message', openCommit, changed && !s.unfinished, 'git-commit'],
    ['Push', s.ahead ? `Send ${s.ahead} to ${s.remote}` : `Send your commits to ${s.remote}`, push, !!s.remote && !s.detached, 'git-push'],
    ['Pull', `Get what is new on ${s.remote}`, () => perform('pull'), !!s.upstream, 'git-pull'],
    ['Switch or create a branch…', `Now on ${s.branch || 'no branch'}`, openBranches, true, 'git-branch'],
    ['Check the remote', `Ask ${s.remote} for news. Changes nothing here`, checkRepo, !!s.remote, 'git-check'],
    ['Set changes aside', 'Keeps them in a stash until you bring them back', () => git({ do: 'stash' }, 'Your changes are set aside.'), changed && !s.unfinished],
    ['Bring back changes', s.stash, () => perform('unstash'), !!s.stashes && !s.unfinished],
    ['Take back the last commit', 'Its changes stay, uncommitted', () => git({ do: 'undo' }, 'The commit is taken back. Its changes are still here.'), !s.empty && !s.unfinished]
  ]
  return list.filter(([, , , show]) => show).map(([title, about, run, , id]) => ({ id, title: `Git: ${title}`, about, run, group: 'Git' }))
})
const project = computed<Item[]>(() => taskList.value.map((t) => ({ title: labelOf(t), about: t.command, group: 'Project', run: () => start(t) })))
const extra = computed<Item[]>(() =>
  running.value.flatMap((e) =>
    e.manifest.commands.map((c) => ({
      id: `ext:${e.id}:command:${c.title}`, title: c.title, about: c.about || c.text, group: e.manifest.name, off: c.run !== 'new-agent' && !canSend.value,
      tag: c.run === 'new-agent' ? 'new chat' : c.run === 'type' ? 'add text' : undefined,
      run: () => runCommand(c)
    }))
  )
)
const claude = computed<Item[]>(() =>
  COMMANDS.map((c) => ({
    id: `claude:${c.name}`, title: c.name, about: c.about, group: c.group, code: true, off: !canSend.value, tag: c.args ? 'add text' : undefined,
    run: () => toConversation(c.args ? `${c.name} ` : c.name, !c.args)
  }))
)
const all = computed<Item[]>(() => {
  if (mode === 'files') return files.value.map((p) => ({ title: p, about: '', group: '', run: () => openFile(p) }))
  const talk = [...extra.value, ...own.value.map((i) => ({ ...i, off: !canSend.value })), ...claude.value]
  const paths = query.value.trim().length > 1 && !query.value.startsWith('/') ? files.value.map((p) => ({ title: p, about: '', group: 'Files', run: () => openFile(p) })) : []
  return [...chats.value, ...app.value, ...project.value, ...repo.value, ...talk, ...paths]
})

onMounted(async () => {
  dialog.value?.showModal()
  if (!root.value) return
  void window.api.gitFiles(root.value).then((f) => (files.value = f), () => {})
  if (mode === 'commands')
    own.value = (await window.api.projectCommands(root.value, who.value).catch(() => [])).map((c) => ({
      title: c.name, about: c.about, group: c.source === 'project' ? 'This project' : 'Your commands', code: true, run: () => toConversation(`${c.name} `, false)
    }))
})
const items = computed<Item[]>(() => {
  const found = rank(query.value.replace(/^\//, ''), all.value, (i) => `${i.title} ${i.about}`, 120)
  const q = query.value.trim()
  // Whatever it is, it may have been said in a chat.
  return mode === 'files' || q.length < 2 || q.startsWith('/') ? found : [...found, { title: 'Search in all chats', about: `What was said about “${q}”`, group: '', run: () => Object.assign(state, { searchFor: q, overlay: 'search' }) }]
})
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
      <template v-for="(i, n) in items" v-else :key="n">
        <h3 v-if="mode === 'commands' && !query && i.group !== items[n - 1]?.group">{{ i.group }}<span v-if="i.off"> · open an agent first</span></h3>
        <button class="item" :class="{ on: n === at, off: i.off, wide: !i.about }" @click="run(i)" @mousemove="at = n">
          <span class="t ellipsis" :class="{ mono: i.code || !i.about }">{{ i.title }}</span><span v-if="i.about" class="ellipsis dim">{{ i.about }}</span>
          <span v-if="i.tag" class="tag">{{ i.tag }}</span><kbd v-if="i.id && keyText(i.id)">{{ keyText(i.id) }}</kbd>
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
.item { display: grid; grid-template-columns: 210px minmax(0, 1fr) auto auto; align-items: center; gap: 14px; width: 100%; min-height: 31px; padding: 4px 10px; border-radius: 7px; }
.item.wide { grid-template-columns: minmax(0, 1fr); }
.item.on { background: var(--active); }
.item.off { opacity: .5; }
.t { color: var(--strong); }
.t.mono { font-size: 12.5px; }
.item > .mono:first-child:not(.ellipsis) { grid-column: 1 / 3; overflow-wrap: anywhere; }
.tag { font-size: 11px; color: var(--dim); }
.none { padding: 14px 10px; }
</style>
