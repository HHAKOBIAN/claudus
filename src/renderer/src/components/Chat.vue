<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { ChatItem, ToolUse } from '../../../shared/chat'
import { waitingStep } from '../../../shared/doing'
import { matchesIn, needleOf, type Match } from '../../../shared/find'
import { goal, highlight, scrollTo } from '../archive'
import { chat, items, waitingHere, working } from '../chat'
import { finder, noFinder, rangesIn } from '../find'
import { settings } from '../settings'
import { unsaved } from '../ask'
import Markdown, { Line, Plain } from '../Markdown'
import type { PageRef } from '../../../shared/pages'
import { isDocument, isForPerson, namesIn, type Found } from '../../../shared/paths'
import { offered, pathOf } from '../paths'
import { isAsking } from '../../../shared/sessions'
import { showTerminal } from '../chat'
import { selected, toast } from '../store'
import ClipTag from './ClipTag.vue'
import ContextCard from './ContextCard.vue'
import FilesForYou from './FilesForYou.vue'
import FindBar from './FindBar.vue'
import Icon from './Icon.vue'
import ToolRow from './ToolRow.vue'

type Row = Exclude<ChatItem, { kind: 'tool' }> | { id: string; kind: 'tools'; tools: ToolUse[] } | { id: string; kind: 'work'; text: string }
type Tools = Extract<Row, { kind: 'tools' }>

/** Steps that follow each other form one group, so a long job stays readable. */
function group(list: ChatItem[]): Row[] {
  const out: Row[] = []
  for (const i of list) {
    const last = out[out.length - 1]
    if (i.kind !== 'tool') out.push(i)
    else if (last?.kind === 'tools' && settings.detail !== 'all') last.tools.push(i.tool)
    else out.push({ id: i.id, kind: 'tools', tools: [i.tool] })
  }
  return out
}
/** One turn as its answer, with a line in front that opens the way there. */
function answer(turn: ChatItem[], live: boolean): Row[] {
  const lastStep = turn.findLastIndex((i) => i.kind === 'tool' || i.kind === 'thought')
  const texts = turn.filter((i, n) => i.kind === 'claude' && n > lastStep)
  const kept = new Set<ChatItem>(live ? [] : texts.length ? texts : turn.filter((i) => i.kind === 'claude').slice(-1))
  const way = turn.filter((i) => !kept.has(i) && i.kind !== 'note')
  const rest = turn.filter((i) => kept.has(i) || i.kind === 'note') as Row[]
  if (!way.length) return rest
  const id = `way-${way[0].id}`
  const tools = way.flatMap((i) => (i.kind === 'tool' ? [i.tool] : []))
  return [{ id, kind: 'work', text: tools.length ? summary(tools) : 'Before the answer' }, ...(open.has(id) ? group(way) : []), ...rest]
}
const rows = computed<Row[]>(() => {
  const list = settings.reasoning ? items.value : items.value.filter((i) => i.kind !== 'thought')
  if (settings.detail !== 'final') return group(list)
  const out: Row[] = []
  let from = 0
  for (let n = 0; n <= list.length; n++) {
    if (n < list.length && list[n].kind !== 'user') continue
    out.push(...answer(list.slice(from, n), n === list.length && working.value))
    if (n < list.length) out.push(list[n] as Row)
    from = n + 1
  }
  return out
})
/** What each answer names that a person may want to have somewhere else, by the last message of the answer. */
const answers = computed(() => {
  const out: { id: string; since: number; names: string[]; given: Set<string>; pages: PageRef[] }[] = []
  let since = 0
  let texts: Extract<ChatItem, { kind: 'claude' }>[] = []
  /** What Claude handed over or published on the way there. */
  let given = new Set<string>()
  let made = new Map<string, PageRef>()
  const end = (): void => {
    const names = [...new Set([...given, ...texts.flatMap((t) => namesIn(t.text))])]
    if (texts.length && (names.length || made.size)) out.push({ id: texts[texts.length - 1].id, since, names, given, pages: [...made.values()] })
    texts = []
    given = new Set()
    made = new Map()
  }
  for (const i of items.value) {
    if (i.kind === 'tool') {
      i.tool.files?.forEach((f) => given.add(f))
      if (i.tool.page) made.set(i.tool.page.url, i.tool.page)
    }
    if (i.kind === 'claude') texts.push(i)
    else if (i.kind === 'tool' || i.kind === 'thought') texts = []
    else if (i.kind === 'user') {
      end()
      since = i.at ?? since
    }
  }
  // Until Claude is done, the file may still be half written.
  if (!working.value) end()
  return out
})
const forYou = computed(() => new Map(answers.value.flatMap(({ id, since, names, given, pages }) => {
  const files = new Map<string, Found>()
  for (const n of names) {
    const f = pathOf(n)
    if (f && !f.dir && (given.has(n) || isForPerson(f, since))) files.set(f.path, f)
  }
  return files.size || pages.length ? [[id, { files: [...files.values()], pages }] as [string, { files: Found[]; pages: PageRef[] }]] : []
})))
watch(() => answers.value.flatMap(({ since, names, given }) => names.filter((n) => {
  const f = pathOf(n)
  return given.has(n) || (f ? isForPerson(f, since) : isDocument(n))
})), (names) => { offered.value = names }, { immediate: true })
onBeforeUnmount(() => { offered.value = [] })
/** The last look at the context. What an earlier one says is no longer so. */
const newest = computed(() => items.value.findLast((i) => i.kind === 'note' && i.context)?.id)
/** With only the answers on screen, this is how to see that something happens. */
const doing = computed(() => {
  const last = items.value.at(-1)
  return settings.detail === 'final' && last?.kind === 'tool' ? `${last.tool.verb} ${last.tool.target}` : ''
})
/** Nothing happens in this step until the person says yes. */
const waiting = computed(() => (selected.value && isAsking(selected.value) && !chat.subagent ? waitingStep(items.value) : undefined))
const time = (at: number): string => {
  const d = new Date(at)
  const clock = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === new Date().toDateString() ? clock : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${clock}`
}
const open = reactive(new Set<string>())
const count = (n: number, one: string): string => (n ? `${n} ${one}${n > 1 ? 's' : ''}` : '')
function summary(tools: ToolUse[]): string {
  const files = new Set(tools.filter((t) => t.verb === 'Edited' || t.verb === 'Wrote').map((t) => t.path)).size
  const n = (...verbs: string[]): number => tools.filter((t) => verbs.includes(t.verb)).length
  const reads = n('Read')
  const runs = n('Command')
  const looks = n('Searched for')
  const rest = tools.length - n('Edited', 'Wrote', 'Read', 'Command', 'Searched for')
  const parts = [
    files && `edited ${count(files, 'file')}`, reads && `read ${count(reads, 'file')}`, looks && `searched ${looks === 1 ? 'once' : `${looks} times`}`,
    runs && `ran ${count(runs, 'command')}`, rest && count(rest, 'other step')
  ].filter(Boolean).join(', ')
  return parts[0].toUpperCase() + parts.slice(1)
}
/** While Claude works, the group it is in stays open at its last steps. */
const folded = (r: Tools, last: boolean): boolean => r.tools.length > 3 && !open.has(r.id) && !(last && working.value)
const shown = (r: Tools, last: boolean): ToolUse[] => (last && working.value && !open.has(r.id) ? r.tools.slice(-3) : r.tools)

const el = ref<HTMLElement>()
const inner = ref<HTMLElement>()
const atEnd = ref(true)
const toEnd = (): void => { if (el.value) el.value.scrollTop = el.value.scrollHeight }
function scrolled(): void {
  const e = el.value
  // The last scroll can arrive when the chat is already closed.
  if (!e) return
  atEnd.value = e.scrollHeight - e.scrollTop - e.clientHeight < 40
}
let observer: ResizeObserver | undefined
onMounted(() => {
  // New messages, a wider window or an opened step: stay at the end unless the person scrolled up.
  observer = new ResizeObserver(() => { if (atEnd.value && settings.follow) toEnd() })
  observer.observe(inner.value!)
  observer.observe(el.value!)
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => chat.sessionId + chat.subagent, () => { atEnd.value = true; open.clear(); finding.value = false; void nextTick(toEnd) })
watch(() => chat.loaded, (yes) => { if (yes) void nextTick(toEnd) })
watch(() => waitingHere.value.length, (n, before) => { if (n > before) { atEnd.value = true; void nextTick(toEnd) } })
/** An item can be folded away: behind the answer it led to, or in a group of steps. */
function unfold(n: number): void {
  const item = items.value[n]
  const row = (): Row | undefined => rows.value.find((r) => r.id === item.id || (r.kind === 'tools' && item.kind === 'tool' && r.tools.includes(item.tool)))
  if (!row()) {
    const way = rows.value.findLast((r) => r.kind === 'work' && items.value.findIndex((i) => `way-${i.id}` === r.id) <= n)
    if (way) open.add(way.id)
  }
  const at = row()
  if (at?.kind === 'tools' && at.tools.length > 3) open.add(at.id)
}

// ---- Finding something in this chat ----

const finding = ref(false)
const query = ref('')
const bar = ref<InstanceType<typeof FindBar>>()
const matches = computed(() => (finding.value ? matchesIn(items.value.filter((i) => i.kind !== 'thought' || settings.reasoning), query.value) : []))
const match = ref<Match>()
/** Its place among the matches, also after new messages came in. */
const at = computed(() => matches.value.findIndex((m) => m.id === match.value?.id && m.n === match.value.n))
const ids = computed(() => new Map(items.value.flatMap((i) => (i.kind === 'tool' ? [[i.tool, i.id] as const] : []))))
const inside = (t: ToolUse): boolean => !!match.value?.inside && at.value >= 0 && ids.value.get(t) === match.value.id
const elementOf = (id: string): HTMLElement | null | undefined => el.value?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)

/** Marks every match on screen, and the one it is at more than the others. Gives that one. */
function mark(): Range | undefined {
  CSS.highlights.delete('find')
  CSS.highlights.delete('here')
  const needle = needleOf(query.value)
  if (!finding.value || !inner.value || !needle) return undefined
  let here: Range | undefined
  const all = new Highlight()
  for (const e of inner.value.querySelectorAll<HTMLElement>('[data-id]')) {
    const ranges = rangesIn(e, needle)
    const m = at.value >= 0 && e.dataset.id === match.value?.id ? match.value : undefined
    // Markdown can hide something that was counted, so the nearest one has to do.
    if (m) here = ranges[Math.min(m.n, ranges.length - 1)]
    for (const r of ranges) if (r !== here) all.add(r)
  }
  if (all.size) CSS.highlights.set('find', all)
  if (here) CSS.highlights.set('here', new Highlight(here))
  return here
}
async function goTo(n: number): Promise<void> {
  const to = matches.value[n]
  if (!to) return void (match.value = undefined)
  match.value = { ...to }
  unfold(items.value.findIndex((i) => i.id === to.id))
  await nextTick()
  const here = mark()
  const list = el.value
  const place = here ?? elementOf(to.id)
  if (!list || !place) return
  // A long output scrolls by itself.
  const box = here?.startContainer.parentElement?.closest('pre')
  if (box && box.scrollHeight > box.clientHeight) box.scrollTop += here!.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3
  const room = list.getBoundingClientRect()
  const { top, bottom } = place.getBoundingClientRect()
  if (top > room.top + 56 && bottom < room.bottom - 16) return
  atEnd.value = false
  list.scrollTop += top - room.top - Math.min(140, room.height / 3)
}
const step = (by: number): void => void (matches.value.length && goTo((Math.max(0, at.value) + by + matches.value.length) % matches.value.length))
watch(query, () => { void goTo(0) })
// New messages, or steps that were opened by hand.
watch([matches, rows], () => { if (finding.value) mark() }, { flush: 'post' })
watch(finding, (on) => { if (!on) { match.value = undefined; mark() } })
onMounted(() => (finder.open = () => {
  const chosen = String(getSelection() ?? '').trim()
  if (chosen && chosen.length < 100 && !chosen.includes('\n') && el.value?.contains(getSelection()!.anchorNode)) query.value = chosen
  if (finding.value) return bar.value?.focus()
  finding.value = true
  void nextTick(() => goTo(0))
}))
onBeforeUnmount(() => { noFinder(); finding.value = false; CSS.highlights.delete('find'); CSS.highlights.delete('here') })

/** Goes to the message that the search found, once this chat is there. */
watch(() => [goal.value, chat.loaded, chat.sessionId] as const, async () => {
  const g = goal.value
  if (!g || !chat.loaded || chat.subagent || chat.sessionId !== g.sessionId) return
  goal.value = null
  const n = items.value.findIndex((i) => i.id.startsWith(g.id))
  if (n < 0) return toast('That message is further back than this chat goes here. The search shows it.')
  atEnd.value = false
  const id = items.value[n].id
  unfold(n)
  // After the jump to the end, which every chat starts with.
  await new Promise((r) => setTimeout(r, 60))
  const to = el.value?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)
  if (!to || !el.value || chat.sessionId !== g.sessionId) return
  atEnd.value = false
  highlight('goal', to, g.query)
  scrollTo(el.value, to, 'goal')
  setTimeout(() => CSS.highlights.delete('goal'), 12000)
}, { immediate: true, flush: 'post' })
const copy = (text: string): void => void navigator.clipboard.writeText(text)
</script>

<template>
  <div class="chat">
    <FindBar v-if="finding" ref="bar" v-model="query" :at="at" :count="matches.length" @go="step" @close="finding = false" />
    <div ref="el" class="scroll" :style="{ fontSize: settings.codeSize + 'px' }" tabindex="-1" @scroll.passive="scrolled">
      <div ref="inner" class="inner" role="log" aria-label="Messages">
        <p v-if="chat.cut" class="note">Earlier messages are not shown here. <button class="more" @click="showTerminal(true)">Open the terminal</button> to see them.</p>
        <p v-if="chat.loaded && !rows.length && !waitingHere.length" class="note">{{ chat.missing ? 'This conversation has no messages yet.' : 'No messages yet.' }}</p>

        <template v-for="(r, i) in rows" :key="r.id">
          <time v-if="settings.times && (r.kind === 'user' || r.kind === 'claude') && r.at" class="time" :class="{ mine: r.kind === 'user' }">{{ time(r.at) }}</time>
          <div v-if="r.kind === 'user'" class="user" :data-id="r.id"><span v-if="r.images" class="dim">{{ r.images === 1 ? '1 image' : `${r.images} images` }}{{ r.text || r.clips ? '\n' : '' }}</span><ClipTag v-for="(c, n) in r.clips" :key="n" :clip="c" /><Plain :text="r.text" /></div>
          <template v-else-if="r.kind === 'claude'">
            <div class="claude" :data-id="r.id"><Markdown :text="r.text" /><button class="icon-btn copy" title="Copy this answer" aria-label="Copy this answer" @click="copy(r.text)"><Icon name="copy" /></button></div>
            <FilesForYou v-if="forYou.has(r.id)" v-bind="forYou.get(r.id)!" />
          </template>
          <p v-else-if="r.kind === 'thought'" class="thought" :data-id="r.id" title="Claude's reasoning">{{ r.text }}</p>
          <button v-else-if="r.kind === 'work'" class="fold" :aria-expanded="open.has(r.id)" title="How Claude got there" @click="open.has(r.id) ? open.delete(r.id) : open.add(r.id)"><Icon name="chevron" :class="{ down: open.has(r.id) }" />{{ r.text }}</button>
          <ContextCard v-else-if="r.kind === 'note' && r.context" :report="r.context" :text="r.text" :newest="r.id === newest" />
          <pre v-else-if="r.kind === 'note'" :data-id="r.id" class="note out" :class="{ bad: r.bad }">{{ r.text }}</pre>
          <div v-else class="tools">
            <button v-if="folded(r, i === rows.length - 1)" class="fold" @click="open.add(r.id)"><Icon name="chevron" />{{ summary(r.tools) }}</button>
            <template v-else>
              <button v-if="shown(r, i === rows.length - 1).length < r.tools.length" class="fold" @click="open.add(r.id)"><Icon name="chevron" />{{ r.tools.length - 3 }} earlier {{ r.tools.length === 4 ? 'step' : 'steps' }}</button>
              <button v-else-if="open.has(r.id)" class="fold" @click="open.delete(r.id)"><Icon name="chevron" class="down" />{{ summary(r.tools) }}</button>
              <ToolRow v-for="(t, n) in shown(r, i === rows.length - 1)" :key="n" :tool="t" :waits="t === waiting" :found="inside(t)" :data-id="ids.get(t)" />
            </template>
          </div>
        </template>

        <p v-if="unsaved && !chat.subagent" class="claude unsaved"><Line :text="unsaved" /></p>
        <div v-for="p in waitingHere" :key="p.at" class="user wait" title="Claude reads this when it is ready"><ClipTag v-for="(c, n) in p.clips" :key="n" :clip="c" />{{ p.text }}</div>
        <p v-if="working" class="busy" role="status"><span class="dot working" /><span class="ellipsis">Claude is working{{ doing && `: ${doing}` }}</span></p>
      </div>
    </div>
    <button v-if="!atEnd" class="btn end" @click="toEnd"><Icon name="down" />Latest</button>
  </div>
</template>

<style scoped>
.chat { position: relative; flex: 1; min-height: 0; container-type: size; }
.scroll { height: 100%; overflow-y: auto; outline: none; }
.inner { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px 8px; max-width: 860px; margin: 0 auto; }
.inner > * { flex: none; }
.user { align-self: flex-end; max-width: 88%; padding: 7px 11px; border-radius: 10px; background: var(--selected); color: var(--strong); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.user :deep(a) { color: var(--accent); }
.wait { opacity: .6; }
.claude { position: relative; user-select: text; }
.unsaved { margin: 0; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.unsaved :deep(a) { color: var(--accent); }
.unsaved :deep(.cmd) { cursor: pointer; font-family: var(--mono); font-size: .92em; text-decoration: underline dotted; text-underline-offset: 3px; }
.copy { position: absolute; top: -4px; right: -8px; opacity: 0; background: var(--panel); }
.claude:hover .copy, .copy:focus-visible { opacity: 1; }
.thought { padding-left: 11px; border-left: 2px solid var(--line); color: var(--dim); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.time { font-size: 11px; color: var(--dim); margin-bottom: -7px; }
.time.mine { align-self: flex-end; }
.tools { display: grid; grid-template-columns: minmax(0, 1fr); }
.fold { display: flex; align-items: center; gap: 5px; min-height: 22px; color: var(--dim); }
.fold:hover { color: var(--text); }
.fold svg { width: 12px; height: 12px; }
.down { transform: rotate(90deg); }
.note { margin: 0; color: var(--dim); font-size: 12px; }
.out { font-family: var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.bad { font-family: var(--ui); font-size: inherit; color: var(--red); }
.more { color: var(--accent); }
.busy { display: flex; align-items: center; gap: 8px; color: var(--dim); }
.end { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); box-shadow: 0 4px 16px #0004; }
/* With no room for it, it would cover the bar above. */
@container (max-height: 44px) { .end { display: none; } }
</style>

<style>
.md { overflow-wrap: anywhere; line-height: 1.55; }
.md > * + *, .md blockquote > * + * { margin-top: .6em; }
.md .h { font-weight: 600; color: var(--strong); margin-top: 1em; }
.md .h1 { font-size: 1.2em; } .md .h2 { font-size: 1.1em; }
.md strong { font-weight: 600; color: var(--strong); }
.md ul, .md ol { padding-left: 1.5em; }
.md ul { list-style: disc; } .md ol { list-style: decimal; }
.md li + li { margin-top: .2em; } .md li.task { list-style: none; margin-left: -1.2em; }
.md code { font-family: var(--mono); font-size: .92em; padding: .1em .35em; border-radius: 4px; background: var(--soft); }
.md .code { position: relative; }
.md .code pre { margin: 0; padding: 9px 12px; border-radius: 8px; background: var(--raised); overflow-x: auto; line-height: 1.5; }
.md .code code { padding: 0; background: none; }
.md .code .copy { position: absolute; top: 5px; right: 6px; padding: 1px 8px; border-radius: 5px; font-size: 12px; color: var(--dim); background: var(--control); opacity: 0; }
.md .code:hover .copy, .md .code .copy:focus-visible { opacity: 1; }
.path { cursor: pointer; text-decoration: underline dotted color-mix(in srgb, currentColor 45%, transparent); text-underline-offset: 3px; }
.path:hover, .path:focus-visible { text-decoration-color: currentColor; }
.md .cmd { cursor: pointer; }
/* A whole file has more room than a message, and its headings divide a longer text. */
.doc { max-width: 780px; margin: 0 auto; font-size: 1.08em; line-height: 1.65; }
.doc > * + *, .doc blockquote > * + *, .doc details > * + *, .doc div[style] > * + * { margin-top: .85em; }
.doc .h { line-height: 1.3; margin: 1.6em 0 0; scroll-margin-top: 14px; } .doc > .h:first-child { margin-top: 0; }
.doc .h1 { font-size: 1.85em; letter-spacing: -.015em; } .doc .h2 { font-size: 1.4em; padding-bottom: .3em; border-bottom: 1px solid var(--line); } .doc .h3 { font-size: 1.15em; } .doc .h4, .doc .h5, .doc .h6 { font-size: 1em; }
.doc li + li { margin-top: .3em; } .doc li > p + p, .doc li > .code { margin-top: .5em; }
.doc img { max-width: 100%; object-fit: contain; vertical-align: middle; border-radius: 4px; }
.doc .far { display: inline-block; padding: 0 7px; border: 1px solid var(--line); border-radius: 5px; font-size: .88em; color: var(--dim); }
.doc a.far:hover { color: var(--strong); text-decoration: none; }
.doc summary { cursor: pointer; font-weight: 600; color: var(--strong); }
.doc mark { background: var(--needs-soft); color: inherit; border-radius: 3px; }
.md code.path:hover, .md code.path:focus-visible { background: var(--control); }
.md .cmd:hover, .md .cmd:focus-visible { background: var(--control); text-decoration: underline dotted; text-underline-offset: 3px; }
.md .acts { display: flex; align-items: center; gap: 2px; padding: 4px 5px 4px 12px; border-radius: 8px 8px 0 0; font-size: 12px; color: var(--dim); background: var(--raised); border-bottom: 1px solid var(--line); }
.md .acts span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.md .acts button { padding: 1px 8px; border-radius: 5px; }
.md .acts button:hover, .md .acts button:focus-visible { background: var(--control); color: var(--strong); }
.md .acts + pre { border-radius: 0 0 8px 8px; }
.md a { color: var(--accent); text-decoration: none; } .md a:hover { text-decoration: underline; }
.md blockquote { padding-left: 12px; border-left: 2px solid var(--line); color: var(--dim); }
.md hr { border: 0; border-top: 1px solid var(--line); }
.md .table { overflow-x: auto; }
.md table { border-collapse: collapse; } .md th, .md td { padding: 4px 10px; border: 1px solid var(--line); text-align: left; vertical-align: top; }
.md th { font-weight: 600; color: var(--strong); }
</style>
