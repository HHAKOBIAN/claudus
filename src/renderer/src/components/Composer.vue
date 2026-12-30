<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { COMMANDS } from '../../../shared/commands'
import { rank } from '../../../shared/fuzzy'
import { canAttach } from '../../../shared/sessions'
import { languageName, usualLanguages } from '../../../shared/speech'
import type { ProjectCommand } from '../../../shared/types'
import { textTokens, written } from '../../../shared/video'
import { account, signIn } from '../account'
import { current, currentName, several } from '../accounts'
import { addFiles, addRef, asMention, asVideo, composer, draft, dropVideo, interrupt, isRead, items, leaveSpeech, sending, submit, suggestion, working, type Draft, type Video } from '../chat'
import { active } from '../docs'
import { currentRef } from '../mention'
import { tip } from '../keys'
import { change, settings } from '../settings'
import { ready, speech } from '../speech'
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
const empty = computed(() => !draft.value.text.trim() && !draft.value.refs.length && !draft.value.images.length && !draft.value.videos.length)
const reading = computed(() => draft.value.videos.some((v) => !isRead(v)))
/** Sent before its videos were read, so it goes by itself once they are. */
const soon = shallowRef<{ draft: Draft; videos: number } | null>(null)

const focus = (): void => void nextTick(() => box.value?.focus())
composer.focus = focus
function grow(): void {
  const b = box.value
  if (!b) return
  b.style.height = 'auto'
  b.style.height = `${Math.min(b.scrollHeight, 200)}px`
}
/** A wider box needs fewer lines for the same text. */
let wide = 0
const resized = new ResizeObserver(([e]) => { if (e.contentRect.width !== wide) { wide = e.contentRect.width; grow() } })
watch(box, (now) => { resized.disconnect(); if (now) resized.observe(now) })
onMounted(() => { grow(); composer.focus() })
// The next one can be there before this one goes.
onBeforeUnmount(() => { if (composer.focus === focus) composer.focus = () => {}; resized.disconnect() })
watch(() => draft.value.text, () => nextTick(grow))
watch(() => state.selected, () => { hide(); composer.focus() })

// ---- Suggestions for "/" at the start and "@" anywhere ----
interface Hint { value: string; about: string }
const hints = ref<Hint[]>([])
const at = ref(0)
let own: { root: string; account: string; list: ProjectCommand[] } | undefined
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
    if (own?.root !== cwd || own.account !== current.value) own = { root: cwd, account: current.value, list: await window.api.projectCommands(cwd, current.value).catch(() => []) }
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
  if (reading.value) return void (soon.value = { draft: draft.value, videos: draft.value.videos.length })
  soon.value = null
  const d = draft.value
  const copy = { text: d.text, refs: [...d.refs], images: [...d.images], videos: [...d.videos] }
  const text = [[...copy.refs.map(asMention), copy.text.trim()].filter(Boolean).join(' '), ...copy.videos.map(asVideo)].filter(Boolean).join('\n\n')
  hide()
  if (!(await submit(text, copy.images))) return
  // Keep anything written while it was being sent.
  d.text = d.text === copy.text ? '' : d.text
  d.refs = d.refs.filter((r) => !copy.refs.includes(r))
  d.images = d.images.filter((i) => !copy.images.includes(i))
  d.videos = d.videos.filter((v) => !copy.videos.some((x) => x.id === v.id))
}

// Not when a video could not be read or was taken away, and not when the person goes on writing or goes elsewhere.
watch([draft, () => draft.value.text], () => (soon.value = null))
watch(reading, (yes) => {
  const s = soon.value
  soon.value = null
  if (!yes && s?.draft === draft.value && s.videos <= draft.value.videos.length) void send()
})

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
const called = (ref: string): string => base(ref).replace(/#(\d+)-\1$/, ' line $1').replace('#', ' lines ')
function addImages(paths: string[]): void {
  draft.value.images.push(...paths.filter((p) => !draft.value.images.includes(p)))
  composer.focus()
}
const pickImages = (): void => void window.api.pickImages().then(addImages, fail)
const videoFile = ref<HTMLInputElement>()
function pickedVideos(): void {
  void addFiles([...(videoFile.value!.files ?? [])])
  // So that the same one can be picked again.
  videoFile.value!.value = ''
}
const spoken = (v: Video): string => (v.said && typeof v.said === 'object' ? written(v.said.lines) : '')
const step = (v: Video): string => (soon.value ? 'Sends once it is read' : v.seen ? 'Listening…' : 'Reading…')
function about(v: Video): string {
  if (!v.seen || !v.said) return `${v.seen ? 'Listening to' : 'Reading'} ${v.name}`
  const sound = typeof v.said === 'object' ? ', and what is said in it' : { none: '. It has no sound', quiet: '. Nobody speaks in it', off: ', without the sound' }[v.said]
  return `${v.name}, ${v.seen.length} long. Claude gets ${v.seen.pictures} pictures from it${sound}. That is about ${(v.seen.tokens + textTokens(spoken(v))).toLocaleString()} tokens.`
}
/** The text of this video is open, to read it before it goes to Claude. */
const shown = ref(0)
const text = computed(() => draft.value.videos.find((v) => v.id === shown.value && spoken(v)))
/** Its sound could go along too, but nobody has set that up yet. */
const unheard = computed(() => speech.value.able && !ready.value && settings.speech !== 'off' && draft.value.videos.some((v) => v.said === 'off' && !v.alone))
function setUp(): void {
  if (settings.speech !== 'on') void change({ speech: 'on', languages: settings.languages.length ? settings.languages : usualLanguages(navigator.languages) })
  state.overlay = 'speech'
}
function pasted(e: ClipboardEvent): void {
  const files = [...(e.clipboardData?.files ?? [])]
  if (!files.length) return
  e.preventDefault()
  void addFiles(files)
}

// Files can be dropped anywhere on the conversation.
const form = ref<HTMLElement>()
const dropping = ref(false)
const withFiles = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes('Files')
function over(e: DragEvent): void {
  if (!withFiles(e)) return
  e.preventDefault()
  e.dataTransfer!.dropEffect = 'copy'
  dropping.value = true
}
function left(e: DragEvent): void {
  if (!(e.currentTarget as Node).contains(e.relatedTarget as Node | null)) dropping.value = false
}
function dropped(e: DragEvent): void {
  if (!withFiles(e)) return
  e.preventDefault()
  dropping.value = false
  void addFiles([...e.dataTransfer!.files])
}
watch(form, (now, _, stop) => {
  const place = now?.closest<HTMLElement>('.conv')
  if (!place) return
  const until = new AbortController()
  place.addEventListener('dragover', over, until)
  place.addEventListener('dragleave', left, until)
  place.addEventListener('drop', dropped, until)
  stop(() => until.abort())
})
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
  <div v-if="account && !account.signedIn" class="away"><span class="dim">{{ several ? `${currentName} is not signed in.` : 'Sign in to Claude Code to send messages.' }}</span><button class="btn primary" @click="signIn()">Sign in</button></div>
  <form v-else ref="form" class="composer" :class="{ dropping }" @submit.prevent="send">
    <p v-if="dropping" class="drop">Drop it here to add it to the message</p>
    <p v-if="elsewhere" class="note dim">Open in a terminal or editor. Your message goes on in a copy here, and the original stays as it is.</p>
    <div v-if="hints.length" class="hints" role="listbox" aria-label="Suggestions">
      <button v-for="(h, i) in hints" :key="h.value" type="button" role="option" :aria-selected="i === at" :class="{ on: i === at }" :ref="(e) => { if (i === at) (e as HTMLElement | null)?.scrollIntoView({ block: 'nearest' }) }" @mousemove="at = i" @mousedown.prevent="take(h)"><span class="mono ellipsis">{{ h.value }}</span><span class="dim ellipsis">{{ h.about }}</span></button>
    </div>
    <button v-if="idea" type="button" class="idea" title="Put this in the message (Tab)" @click="useIdea"><Icon name="spark" /><span class="ellipsis">{{ idea }}</span><kbd>Tab</kbd></button>
    <div v-if="draft.refs.length || draft.images.length || draft.videos.length" class="tags">
      <span v-for="r in draft.refs" :key="r" class="tag" :title="r"><Icon name="file" />{{ called(r) }}<button type="button" :aria-label="`Remove ${base(r)}`" @click="draft.refs = draft.refs.filter((x) => x !== r)"><Icon name="close" /></button></span>
      <span v-for="p in draft.images" :key="p" class="tag" :title="p"><Icon name="image" />Image<button type="button" aria-label="Remove image" @click="draft.images = draft.images.filter((x) => x !== p)"><Icon name="close" /></button></span>
      <span v-for="v in draft.videos" :key="v.id" class="tag" :class="{ reading: !isRead(v) }" :style="{ '--share': v.share }" :title="about(v)"><Icon name="video" /><span class="ellipsis">{{ v.name }}</span><span class="dim">{{ isRead(v) ? `${v.seen!.length}, ${v.seen!.pictures} pictures${v.said === 'quiet' ? ', nobody speaks' : ''}` : step(v) }}</span><button v-if="spoken(v)" type="button" class="said" :aria-expanded="shown === v.id" title="Read it before you send it" @click="shown = shown === v.id ? 0 : v.id">What is said</button><button v-else-if="v.seen && !v.said" type="button" class="said" @click="leaveSpeech(v)">Skip the sound</button><button type="button" :aria-label="`Remove ${v.name}`" @click="dropVideo(v)"><Icon name="close" /></button></span>
    </div>
    <section v-if="text && typeof text.said === 'object' && text.said" class="speech" aria-label="What is said in the video">
      <p class="dim">{{ languageName(text.said.language) }}, written down by Whisper. Claude gets this with the pictures, and is told that words can be wrong.{{ text.said.cut ? ' It is only the first hour.' : '' }}</p>
      <p class="lines" tabindex="0">{{ spoken(text) }}</p>
      <div><button type="button" class="btn" @click="leaveSpeech(text), composer.focus()">Send only the pictures</button><button type="button" class="btn" @click="shown = 0, composer.focus()">Close</button></div>
    </section>
    <p v-if="unheard" class="offer"><Icon name="sound" /><span v-if="speech.loading" class="grow">The language model is on its way, {{ Math.floor(speech.loading.share * 100) }}%. Then Claude also gets what is said. You can send the pictures now.</span><template v-else><span class="grow">{{ settings.speech === 'on' ? 'Claude only gets the pictures, because the language model for the sound is missing.' : 'This video has sound. Claude only gets the pictures so far. Claudus can also write down what is said.' }}</span><button type="button" class="btn primary" @click="setUp">Set it up</button><button v-if="settings.speech === 'ask'" type="button" class="btn quiet" title="You can change this in the settings" @click="change({ speech: 'off' })">Only pictures</button></template></p>
    <div class="line">
      <Menu label="Add to the message" :hint="tip('Add to the message', 'add')" opens="add" up>
        <template #button><span class="icon-btn"><Icon name="plus" /></span></template>
        <template #default="{ close }">
          <button type="button" class="entry" @click="close(), type('@')"><Icon name="file" /><strong>A file</strong><small>Or type @ and its name</small></button>
          <button v-if="lines" type="button" class="entry" @click="close(), addRef(lines)"><Icon name="mention" /><strong>{{ lines.includes('#') ? 'The selected lines' : 'The open file' }}</strong><small>{{ called(lines) }}</small></button>
          <button type="button" class="entry" @click="close(), pickImages()"><Icon name="image" /><strong>An image</strong><small>Or drop it here</small></button>
          <button type="button" class="entry" :title="`Claude can't watch videos. It gets pictures of what happens, with the time on each, and ${ready ? 'what is said as text' : 'no sound'}.`" @click="close(), videoFile!.click()"><Icon name="video" /><strong>A video</strong><small>{{ ready ? 'As pictures, with what is said' : 'As pictures, no sound' }}</small></button>
          <button type="button" class="entry" @click="close(), type('/')"><Icon name="command" /><strong>A command</strong><small>Or type /</small></button>
        </template>
      </Menu>
      <input ref="videoFile" type="file" accept="video/*,.mkv" multiple hidden aria-label="Video files" @change="pickedVideos" />
      <textarea ref="box" v-model="draft.text" rows="1" spellcheck="false" aria-label="Message" :placeholder="hint" @input="suggest" @keydown="key" @paste="pasted" @blur="hide" />
      <button v-if="working && empty && !elsewhere" type="button" class="round stop" title="Stop the answer (Esc)" aria-label="Stop the answer" @click="interrupt"><Icon name="stop" /></button>
      <button v-else class="round" :disabled="empty || sending || !!soon" :title="reading ? 'Sends once the video is read' : `Send (${settings.enterSends ? 'Enter' : sendKey})`" aria-label="Send"><span v-if="sending || soon" class="dot working" /><Icon v-else name="send" /></button>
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
.tag svg { flex: none; width: 13px; color: var(--dim); }
.tag .ellipsis { max-width: 220px; }
.tag.reading { background: linear-gradient(90deg, var(--active) calc(var(--share) * 100%), var(--control) 0); }
.composer.dropping { border-color: var(--accent); }
.drop { position: absolute; inset: 0; z-index: 6; display: grid; place-items: center; border-radius: 11px; background: var(--raised); color: var(--strong); pointer-events: none; }
.tag button:not(.said) { display: inline-grid; place-items: center; width: 20px; height: 22px; }
.said { padding: 0 4px; color: var(--accent); }
.said:hover { text-decoration: underline; }
.speech { display: grid; gap: 7px; margin: 6px 6px 0; padding: 9px 11px; border-radius: 9px; background: var(--panel); border: 1px solid var(--line); }
.speech .dim { font-size: 12px; }
.lines { max-height: 190px; overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; line-height: 1.55; }
.speech div { display: flex; gap: 6px; }
.offer { display: flex; align-items: center; gap: 8px; margin: 6px 6px 0; padding: 6px 7px 6px 9px; border-radius: 9px; font-size: 12.5px; background: var(--control); }
.offer svg { flex: none; color: var(--accent); }
.offer .grow { flex: 1; min-width: 0; }
.offer .btn { flex: none; }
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
