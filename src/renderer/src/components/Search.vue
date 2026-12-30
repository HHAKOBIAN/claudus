<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Excerpt, Hit, Line, Results } from '../../../shared/archive'
import { projectOf } from '../../../shared/sessions'
import { tagOf } from '../accounts'
import { ask, day, highlight, openFound, scrollTo } from '../archive'
import Markdown, { Plain } from '../Markdown'
import { fail, project, state } from '../store'
import Icon from './Icon.vue'

/** Finds what was said in any chat, also in those that ended long ago, and shows it with what was said around it. */
const dialog = ref<HTMLDialogElement>()
const input = ref<HTMLInputElement>()
const listEl = ref<HTMLElement>()
const readEl = ref<HTMLElement>()
const base = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p
const here = ref(false)
const query = computed({ get: () => state.searchFor, set: (v) => (state.searchFor = v) })

// ---- What was found ----
const found = shallowRef<Results>({ hits: [], more: 0, read: 0, of: 0 })
const busy = ref(true)
/** What the list on screen is the answer to. */
const answered = ref('')
let last = 0
async function look(): Promise<void> {
  const mine = ++last
  const q = query.value
  busy.value = true
  const take = (r: Results): void => {
    if (mine !== last) return
    // While it still reads, the first empty answers would only make the list flicker.
    if (r.hits.length || r.read === r.of || !found.value.hits.length) Object.assign(answered, { value: q.trim() }), (found.value = r)
    else found.value = { ...found.value, read: r.read, of: r.of }
  }
  try {
    const r = await ask((n) => window.api.search(n, q, here.value ? project.value ?? '' : ''), (p) => 'hits' in p && take(p))
    if (r) take(r)
  } catch (e) {
    if (mine === last) fail(e)
  } finally {
    if (mine === last) busy.value = false
  }
}
let soon: ReturnType<typeof setTimeout> | undefined
watch(query, () => {
  clearTimeout(soon)
  soon = setTimeout(look, 90)
})
watch(here, look)

interface Row { hit: Hit; line?: Line; key: string }
const rows = computed<Row[]>(() => found.value.hits.flatMap((hit) => (hit.lines.length ? hit.lines.map((line): Row => ({ hit, line, key: `${hit.sessionId} ${line.id}` })) : [{ hit, key: hit.sessionId }])))
/** The person went to this one. Until then it is the first. */
const chosen = ref('')
watch(query, () => (chosen.value = ''))
const at = computed(() => Math.max(0, rows.value.findIndex((r) => r.key === chosen.value)))
const row = computed<Row | undefined>(() => rows.value[at.value])
const total = computed(() => found.value.hits.reduce((n, h) => n + h.count, 0))
const news = computed(() => {
  const { hits, more, read, of } = found.value
  if (busy.value && read < of) return `Reading your chats: ${read} of ${of}`
  if (!answered.value) return busy.value ? 'Reading your chats…' : of === 1 ? '1 chat on this computer' : `${of} chats on this computer`
  if (!hits.length) return busy.value ? 'Searching…' : `Nothing found in ${of === 1 ? '1 chat' : `${of} chats`}.`
  const chats = hits.length === 1 ? '1 chat' : `${hits.length} chats`
  return `${total.value === 1 ? '1 message' : `${total.value} messages`} in ${chats}${more ? `. ${more} older chats match too, so add a word` : ''}`
})
watch(at, () => nextTick(() => listEl.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })))

// ---- What was said around it ----
const text = shallowRef<Excerpt | null>(null)
/** The message in the middle of it. */
const focus = ref('')
let reads = 0
async function read(id: string, before = 8, after = 16): Promise<void> {
  const mine = ++reads
  const r = row.value
  if (!r) return
  const got = await window.api.readChat(r.hit.sessionId, answered.value, id, before, after).catch(() => null)
  if (mine !== reads) return
  text.value = got
  focus.value = id
  await nextTick()
  highlight('found', readEl.value, answered.value)
  const el = readEl.value
  const to = id ? el?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`) : null
  if (el && to) scrollTo(el, to, 'found')
  else if (el) el.scrollTop = el.scrollHeight
}
watch(() => [row.value?.key, answered.value], () => {
  if (row.value && answered.value) void read(row.value.line?.id ?? '', row.value.line ? 8 : 20)
  else text.value = null
})
async function wider(way: 'before' | 'after'): Promise<void> {
  const mine = ++reads
  const t = text.value
  const r = row.value
  const el = readEl.value
  if (!t || !r || !el) return
  const middle = Math.max(0, t.messages.findIndex((m) => m.id === focus.value))
  const id = focus.value || t.messages[middle]?.id || ''
  const got = await window.api.readChat(r.hit.sessionId, answered.value, id, middle + (way === 'before' ? 40 : 0), t.messages.length - middle - 1 + (way === 'after' ? 40 : 0)).catch(() => null)
  if (!got || mine !== reads) return
  const end = el.scrollHeight - el.scrollTop
  text.value = got
  await nextTick()
  // What was on screen stays where it was.
  if (way === 'before') el.scrollTop = el.scrollHeight - end
  highlight('found', el, answered.value)
}
const place = computed(() => (text.value ? text.value.matches.indexOf(focus.value) : -1))
function step(by: number): void {
  const all = text.value?.matches ?? []
  const next = all[(place.value + by + all.length) % all.length]
  if (next) void read(next)
}

const close = (): void => dialog.value?.close()
const open = (r: Row | undefined): void => { if (r) void openFound(r.hit.sessionId, focus.value || r.line?.id, answered.value) }
function key(e: KeyboardEvent): void {
  const n = rows.value.length
  if (e.key === 'Enter' && !e.isComposing) open(row.value)
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) chosen.value = rows.value[(at.value + (e.key === 'ArrowDown' ? 1 : n - 1)) % n].key
  else return
  e.preventDefault()
}
onMounted(() => {
  dialog.value?.showModal()
  input.value?.select()
  void look()
})
onBeforeUnmount(() => {
  clearTimeout(soon)
  last++
  CSS.highlights.delete('found')
})
</script>

<template>
  <dialog ref="dialog" class="search" aria-label="Search in all chats" @close="state.overlay === 'search' && (state.overlay = null)" @mousedown.self="close">
    <div class="box">
      <header>
        <Icon name="search" />
        <input ref="input" v-model="query" type="text" autofocus spellcheck="false" placeholder="Search in all chats" aria-label="Search for" role="combobox" aria-controls="found" aria-expanded="true" @keydown="key" />
        <div v-if="project" class="scope" role="group" aria-label="Where to search"><button :aria-pressed="!here" @click="here = false">All projects</button><button :aria-pressed="here" :title="project" @click="here = true"><span class="ellipsis">{{ base(project) }}</span></button></div>
        <button class="icon-btn" title="Close (Esc)" aria-label="Close" @click="close"><Icon name="close" /></button>
      </header>
      <div v-if="answered && rows.length" class="both">
        <div id="found" ref="listEl" class="list" role="listbox" aria-label="Found">
          <template v-for="(r, i) in rows" :key="r.key">
            <div v-if="r.hit !== rows[i - 1]?.hit" class="chat" :class="{ on: !r.line && i === at }" @click="chosen = r.key" @dblclick="open(r)">
              <strong class="ellipsis"><template v-for="(p, n) in r.hit.title" :key="n"><mark v-if="p.hit">{{ p.text }}</mark><template v-else>{{ p.text }}</template></template></strong><span class="when"><span v-if="tagOf(r.hit.account)" class="holder">{{ tagOf(r.hit.account) }}</span><span class="dim">{{ day(r.hit.at) }}</span></span>
              <small class="dim ellipsis">{{ base(projectOf(r.hit.cwd)) }}</small><small v-if="r.hit.count > r.hit.lines.length" class="dim">{{ r.hit.count }} messages</small>
            </div>
            <button type="button" role="option" class="line" :class="{ name: !r.line }" :aria-selected="i === at" tabindex="-1" @click="chosen = r.key" @dblclick="open(r)">
              <template v-if="r.line"><span class="who dim">{{ r.line.me ? 'You' : 'Claude' }}</span><span class="said"><template v-for="(p, n) in r.line.pieces" :key="n"><mark v-if="p.hit">{{ p.text }}</mark><template v-else>{{ p.text }}</template></template></span></template>
              <span v-else class="dim">Only its name matches</span>
            </button>
          </template>
        </div>
        <section v-if="row" class="read" aria-label="What was said">
          <div class="bar">
            <span v-if="place >= 0 && text" class="dim">{{ place + 1 }} of {{ text.matches.length }}</span>
            <template v-if="text && text.matches.length > 1"><button class="icon-btn" title="The match before" aria-label="The match before" @click="step(-1)"><Icon name="chevron" class="up" /></button><button class="icon-btn" title="The next match" aria-label="The next match" @click="step(1)"><Icon name="chevron" class="down" /></button></template>
            <span class="gap" /><button class="btn primary" @click="open(row)">Open this chat</button>
          </div>
          <div ref="readEl" class="text" tabindex="-1">
            <template v-if="text">
              <button v-if="text.before" class="more" @click="wider('before')">Earlier messages</button>
              <template v-for="m in text.messages" :key="m.id">
                <div class="msg" :class="{ me: m.me, here: m.id === focus }" :data-id="m.id"><Plain v-if="m.me" :text="m.text" /><Markdown v-else :text="m.text" /></div>
              </template>
              <button v-if="text.after" class="more" @click="wider('after')">Later messages</button>
            </template>
          </div>
        </section>
      </div>
      <div v-else class="empty dim">
        <p v-if="answered && !busy">{{ here ? 'Nothing found in the chats of this project.' : 'Nothing found.' }} <button v-if="here" class="link" @click="here = false">Search in all projects</button></p>
        <template v-else-if="!query.trim()">
          <p>Type what you remember: a file, an error, an idea. All words have to be in the same message.</p>
          <p>Words in quotes are found exactly like that: <kbd>"cache key"</kbd></p>
        </template>
      </div>
      <footer class="dim"><span role="status">{{ news }}</span><span v-if="busy && found.read < found.of" class="track"><i :style="{ width: `${(found.read / found.of) * 100}%` }" /></span><span class="gap" /><span class="keys"><kbd>↑</kbd> <kbd>↓</kbd> to choose, <kbd>Enter</kbd> to open. Steps and subagents are not searched.</span></footer>
    </div>
  </dialog>
</template>

<style scoped>
.search { width: min(1040px, 94vw); height: min(760px, 86vh); max-height: none; }
.search[open] { display: flex; }
.box { display: flex; flex-direction: column; width: 100%; min-width: 0; }
header { display: flex; align-items: center; gap: 10px; flex: none; padding: 8px 8px 8px 16px; border-bottom: 1px solid var(--line); }
header > svg { flex: none; color: var(--dim); }
header input { flex: 1; min-width: 0; height: 34px; border: 0 !important; background: none !important; padding: 0 !important; font-size: 15px; outline: none; }
.scope { display: flex; gap: 2px; flex: none; padding: 2px; border-radius: 8px; background: var(--panel); }
.scope button { max-width: 160px; height: 24px; padding: 0 10px; border-radius: 6px; font-size: 12px; color: var(--dim); }
.scope button:hover { color: var(--strong); }
.scope span { display: block; }
.scope [aria-pressed='true'] { background: var(--control-hover); color: var(--strong); }
.both { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(260px, 5fr) 7fr; }
.list { overflow-y: auto; padding: 4px 8px 10px; border-right: 1px solid var(--line); }
.chat { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 10px; padding: 11px 8px 3px; }
.chat strong { font-weight: 600; color: var(--strong); }
.chat .dim { font-size: 12px; line-height: 19px; }
.when { display: flex; align-items: center; gap: 7px; }
.line { display: grid; grid-template-columns: 42px minmax(0, 1fr); gap: 4px; width: 100%; padding: 5px 8px; border-radius: 7px; font-size: 12px; }
.line.name { display: block; }
.line:hover { background: var(--hover); }
.line[aria-selected='true'] { background: var(--active); }
.said { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; overflow-wrap: anywhere; }
mark { background: color-mix(in srgb, var(--needs) 30%, transparent); color: var(--strong); border-radius: 3px; }
.read { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.bar { display: flex; align-items: center; gap: 4px; flex: none; min-height: 44px; padding: 0 10px 0 16px; border-bottom: 1px solid var(--line); }
.bar > .dim { font-size: 12px; margin-right: 4px; font-variant-numeric: tabular-nums; }
.gap { flex: 1; }
.up { transform: rotate(-90deg); } .down { transform: rotate(90deg); }
.text { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; padding: 14px 16px 20px; outline: none; user-select: text; }
.text > * { flex: none; }
.msg { overflow-wrap: anywhere; }
.msg.me { align-self: flex-end; max-width: 88%; padding: 7px 11px; border-radius: 10px; background: var(--selected); color: var(--strong); white-space: pre-wrap; }
.msg.here:not(.me) { padding-left: 11px; margin-left: -13px; border-left: 2px solid var(--needs); }
.msg.here.me { box-shadow: 0 0 0 1px var(--needs); }
.more { align-self: center; color: var(--accent); font-size: 12px; }
.empty { flex: 1; padding: 26px 20px; }
.empty p + p { margin-top: 6px; }
.link { color: var(--accent); }
footer { display: flex; align-items: center; gap: 10px; flex: none; min-height: 34px; padding: 4px 16px; border-top: 1px solid var(--line); font-size: 12px; }
.track { width: 90px; height: 4px; border-radius: 2px; background: var(--control-hover); overflow: hidden; }
.track i { display: block; height: 100%; background: var(--accent); }
/* One above the other when there is no room next to each other. */
@media (max-width: 860px) {
  .both { grid-template-columns: minmax(0, 1fr); grid-template-rows: 5fr 6fr; }
  .list { border-right: 0; border-bottom: 1px solid var(--line); }
  .keys { display: none; }
}
</style>
