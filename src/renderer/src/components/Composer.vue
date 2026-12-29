<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { COMMANDS } from '../../../shared/commands'
import { rank } from '../../../shared/fuzzy'
import { canAttach } from '../../../shared/sessions'
import type { ProjectCommand } from '../../../shared/types'
import { account, signIn } from '../account'
import { addRef, asMention, composer, draft, interrupt, items, sending, submit, suggestion, working } from '../chat'
import { active } from '../docs'
import { currentRef } from '../mention'
import { settings } from '../settings'
import { fail, selected, state } from '../store'
import Icon from './Icon.vue'
import Menu from './Menu.vue'

const box = ref<HTMLTextAreaElement>()
const s = computed(() => selected.value)
/** Someone has it open in a terminal or another editor, so a message here goes on in a copy. */
const elsewhere = computed(() => !!s.value && !canAttach(s.value) && s.value.kind !== 'past')
const folder = computed(() => s.value?.cwd ?? state.folder)
const sendKey = window.api.platform === 'darwin' ? '⌘↩' : 'Ctrl+Enter'
const hint = computed(() => working.value && !elsewhere.value ? 'Add a message. Claude reads it as soon as it can.' : !s.value ? 'What should Claude do?' : elsewhere.value ? 'Continue in a copy' : 'Message Claude')
const base = (p: string): string => p.split(/[\\/]/).pop() ?? p
const empty = computed(() => !draft.value.text.trim() && !draft.value.refs.length && !draft.value.images.length)

composer.focus = () => void nextTick(() => box.value?.focus())
function grow(): void {
  const b = box.value
  if (!b) return
  b.style.height = 'auto'
  b.style.height = `${Math.min(b.scrollHeight, 200)}px`
}
onMounted(() => { grow(); composer.focus() })
onBeforeUnmount(() => (composer.focus = () => {}))
watch(() => draft.value.text, () => nextTick(grow))
watch(() => state.selected, () => { hide(); composer.focus() })

// ---- Suggestions for "/" at the start and "@" anywhere ----
interface Hint { value: string; about: string }
const hints = ref<Hint[]>([])
const at = ref(0)
let own: { root: string; list: ProjectCommand[] } | undefined
let files: { root: string; time: number; list: string[] } | undefined
let turn = 0
const hide = (): void => { turn++; hints.value = [] }

async function suggest(): Promise<void> {
  const mine = ++turn
  const before = draft.value.text.slice(0, box.value?.selectionStart ?? 0)
  const cwd = folder.value
  const slash = /^\/(\S*)$/.exec(before)
  const mention = /(?:^|\s)@([^\s@]*)$/.exec(before)
  let next: Hint[] = []
  if (slash && cwd) {
    if (own?.root !== cwd) own = { root: cwd, list: await window.api.projectCommands(cwd).catch(() => []) }
    const all = [...COMMANDS.map((c) => ({ value: c.name, about: c.about })), ...own.list.map((c) => ({ value: c.name, about: c.about }))]
    next = rank(slash[1], all, (c) => c.value, 40)
  } else if (mention && cwd) {
    if (files?.root !== cwd || Date.now() - files.time > 15000) files = { root: cwd, time: Date.now(), list: await window.api.gitFiles(cwd).catch(() => []) }
    next = rank(mention[1], files.list, (f) => f, 40).map((f) => ({ value: f, about: '' }))
  }
  if (mine !== turn) return
  hints.value = next
  at.value = 0
}
function take(h: Hint): void {
  const b = box.value!
  const end = b.selectionStart
  const text = draft.value.text
  if (h.value.startsWith('/')) draft.value.text = `${h.value} ${text.slice(end).trimStart()}`
  else {
    // A chosen file becomes a tag that is easy to see and to remove.
    const start = text.slice(0, end).lastIndexOf('@')
    draft.value.text = text.slice(0, start) + text.slice(end).trimStart()
    addRef(h.value)
  }
  hide()
  composer.focus()
}

/** Claude Code's idea for the next message, for as long as nothing is written. */
const idea = computed(() => (empty.value && !elsewhere.value && !hints.value.length ? suggestion.value : ''))
function useIdea(): void {
  draft.value.text = idea.value
  composer.focus()
}

// ---- Sending ----
async function send(): Promise<void> {
  if (empty.value || sending.value) return
  const d = draft.value
  const copy = { text: d.text, refs: [...d.refs], images: [...d.images] }
  const text = [...copy.refs.map(asMention), copy.text.trim()].filter(Boolean).join(' ')
  hide()
  if (!(await submit(text, copy.images))) return
  // Keep anything written while it was being sent.
  d.text = d.text === copy.text ? '' : d.text
  d.refs = d.refs.filter((r) => !copy.refs.includes(r))
  d.images = d.images.filter((i) => !copy.images.includes(i))
}

let back = -1
function key(e: KeyboardEvent): void {
  if (e.isComposing) return
  const n = hints.value.length
  if (n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) at.value = (at.value + (e.key === 'ArrowDown' ? 1 : n - 1)) % n
  else if (n && (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && draft.value.text.trim() !== hints.value[at.value].value))) take(hints.value[at.value])
  else if (n && e.key === 'Escape') hide()
  else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || (settings.enterSends && !e.shiftKey))) void send()
  else if (e.key === 'Escape' && working.value) void interrupt()
  else if (e.key === 'Tab' && !e.shiftKey && idea.value) useIdea()
  else if ((e.key === 'ArrowUp' && (!draft.value.text || back >= 0)) || (e.key === 'ArrowDown' && back >= 0)) {
    const said = items.value.flatMap((i) => (i.kind === 'user' && i.text && !i.answer ? [i.text] : [])).reverse()
    back = Math.max(-1, Math.min(said.length - 1, back + (e.key === 'ArrowUp' ? 1 : -1)))
    draft.value.text = said[back] ?? ''
  } else {
    if (e.key.length === 1 || e.key === 'Backspace') back = -1
    return
  }
  e.preventDefault()
}

// ---- Adding things. Only what the person picks is ever attached. ----
const lines = computed(() => (active.value ? currentRef() : null))
function addImages(paths: string[]): void {
  draft.value.images.push(...paths.filter((p) => !draft.value.images.includes(p)))
  composer.focus()
}
const pickImages = (): void => void window.api.pickImages().then(addImages, fail)
async function pasted(e: ClipboardEvent): Promise<void> {
  const images = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
  if (!images.length) return
  e.preventDefault()
  for (const f of images) {
    try {
      addImages([await window.api.pasteImage(new Uint8Array(await f.arrayBuffer()), f.type)])
    } catch (err) {
      fail(err)
    }
  }
}
function type(ch: string): void {
  const b = box.value!
  const pos = b.selectionStart
  const t = draft.value.text
  const gap = ch === '@' && pos && !/\s/.test(t[pos - 1]) ? ' ' : ''
  draft.value.text = ch === '/' ? '/' : t.slice(0, pos) + gap + ch + t.slice(pos)
  const caret = ch === '/' ? 1 : pos + gap.length + 1
  void nextTick(() => { b.focus(); b.setSelectionRange(caret, caret); void suggest() })
}
</script>

<template>
  <div v-if="account && !account.signedIn" class="away"><span class="dim">Sign in to Claude Code to send messages.</span><button class="btn primary" @click="signIn()">Sign in</button></div>
  <form v-else class="composer" @submit.prevent="send">
    <p v-if="elsewhere" class="note dim">Open in a terminal or editor. Your message goes on in a copy here, and the original stays as it is.</p>
    <div v-if="hints.length" class="hints" role="listbox" aria-label="Suggestions">
      <button v-for="(h, i) in hints" :key="h.value" type="button" role="option" :aria-selected="i === at" :class="{ on: i === at }" :ref="(e) => { if (i === at) (e as HTMLElement | null)?.scrollIntoView({ block: 'nearest' }) }" @mousemove="at = i" @mousedown.prevent="take(h)"><span class="mono ellipsis">{{ h.value }}</span><span class="dim ellipsis">{{ h.about }}</span></button>
    </div>
    <button v-if="idea" type="button" class="idea" title="Put this in the message (Tab)" @click="useIdea"><Icon name="spark" /><span class="ellipsis">{{ idea }}</span><kbd>Tab</kbd></button>
    <div v-if="draft.refs.length || draft.images.length" class="tags">
      <span v-for="r in draft.refs" :key="r" class="tag" :title="r"><Icon name="file" />{{ base(r).replace('#', ' lines ') }}<button type="button" :aria-label="`Remove ${base(r)}`" @click="draft.refs = draft.refs.filter((x) => x !== r)"><Icon name="close" /></button></span>
      <span v-for="p in draft.images" :key="p" class="tag" :title="p"><Icon name="image" />Image<button type="button" aria-label="Remove image" @click="draft.images = draft.images.filter((x) => x !== p)"><Icon name="close" /></button></span>
    </div>
    <div class="line">
      <Menu label="Add to the message" up>
        <template #button><span class="icon-btn"><Icon name="plus" /></span></template>
        <template #default="{ close }">
          <button type="button" class="entry" @click="close(), type('@')"><Icon name="file" /><strong>A file</strong><small>Or type @ and its name</small></button>
          <button v-if="lines" type="button" class="entry" @click="close(), addRef(lines)"><Icon name="mention" /><strong>{{ lines.includes('#') ? 'The selected lines' : 'The open file' }}</strong><small>{{ base(lines).replace('#', ' lines ') }}</small></button>
          <button type="button" class="entry" @click="close(), pickImages()"><Icon name="image" /><strong>An image</strong><small>Or paste it</small></button>
          <button type="button" class="entry" @click="close(), type('/')"><Icon name="command" /><strong>A command</strong><small>Or type /</small></button>
        </template>
      </Menu>
      <textarea ref="box" v-model="draft.text" rows="1" spellcheck="false" aria-label="Message" :placeholder="hint" @input="suggest" @keydown="key" @paste="pasted" @blur="hide" />
      <button v-if="working && empty && !elsewhere" type="button" class="round stop" title="Stop the answer (Esc)" aria-label="Stop the answer" @click="interrupt"><Icon name="stop" /></button>
      <button v-else class="round" :disabled="empty || sending" :title="`Send (${settings.enterSends ? 'Enter' : sendKey})`" aria-label="Send"><span v-if="sending" class="dot working" /><Icon v-else name="send" /></button>
    </div>
  </form>
</template>

<style scoped>
.composer { position: relative; flex: none; width: calc(100% - 16px); max-width: 844px; margin: 0 auto 8px; background: var(--raised); border: 1px solid var(--line); border-radius: 12px; }
.composer:focus-within { border-color: color-mix(in srgb, var(--line) 45%, var(--accent)); }
.line { display: flex; align-items: flex-end; gap: 4px; padding: 4px; }
textarea { flex: 1; min-width: 0; min-height: 28px; height: 28px; padding: 4px 2px; border: 0; background: none; resize: none; outline: none; line-height: 20px; }
.round { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 9px; background: var(--accent); color: var(--on-accent); flex: none; }
.round:disabled { background: var(--control); color: var(--dim); }
.round.stop { background: var(--control-hover); color: var(--strong); }
.tags { display: flex; flex-wrap: wrap; gap: 4px; padding: 6px 6px 0; }
.tag { display: inline-flex; align-items: center; gap: 4px; height: 22px; padding-left: 5px; border-radius: 6px; font-size: 12px; background: var(--control); }
.tag svg { width: 13px; color: var(--dim); }
.tag button { display: inline-grid; place-items: center; width: 20px; height: 22px; }
.tag button:hover svg { color: var(--strong); }
.hints { position: absolute; left: 0; right: 0; bottom: calc(100% + 6px); max-height: 252px; overflow-y: auto; padding: 5px; background: var(--raised); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 10px 34px #0005; z-index: 5; }
.hints button { display: grid; grid-template-columns: minmax(0, auto) minmax(0, 1fr); gap: 12px; width: 100%; padding: 4px 9px; border-radius: 6px; }
.hints .on { background: var(--active); }
.hints .mono { font-size: 12.5px; color: var(--strong); }
.idea { display: flex; align-items: center; gap: 7px; max-width: calc(100% - 12px); margin: 6px 6px 0; padding: 4px 6px 4px 8px; border-radius: 8px; background: var(--control); color: var(--strong); }
.idea:hover { background: var(--control-hover); }
.idea svg { flex: none; width: 14px; color: var(--accent); }
.away { display: flex; align-items: center; justify-content: center; gap: 12px; flex: none; padding: 10px 14px; border-top: 1px solid var(--line); }
.note { padding: 6px 10px 0; font-size: 12px; }
</style>
