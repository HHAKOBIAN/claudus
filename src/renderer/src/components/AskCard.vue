<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { flat, isOwn, isPlan, isRecommended, isReview, labelOf, withoutTag } from '../../../shared/ask'
import { snippetOf } from '../../../shared/snippets'
import { answer, answering, ask, choose, questions, refusal, reply, useScreen, type Answer } from '../ask'
import { account, limits, refreshUsage } from '../account'
import { composer, items } from '../chat'
import Markdown, { Line, Plain } from '../Markdown'
import { ask as offer, copy } from '../snippets'
import Icon from './Icon.vue'
import Meter from './Meter.vue'

/** What Claude asks, in place of the message box: its answers to choose from, and a line for an own one. */
interface Row { n: number; label: string; about: string; best: boolean }

const el = ref<HTMLElement>()
const at = ref(0)
const answers = ref<Answer[]>([])
const own = ref('')
const list = computed(() => questions.value?.questions)
const q = computed(() => list.value?.[at.value])
const mine = computed(() => answers.value[at.value])
let last = ''
watch(() => questions.value?.id, (id) => {
  // It can be away for a moment, and then what was picked so far still counts.
  if (!id || id === last) return
  last = id
  at.value = 0
  answers.value = (list.value ?? []).map(() => ({ picks: [], own: '' }))
}, { immediate: true })
watch(() => ask.value?.question, () => { own.value = '' })

const rows = computed<Row[]>(() =>
  q.value ? q.value.options.map((o, i) => ({ n: i, label: withoutTag(o.label), about: o.about, best: isRecommended(o.label) }))
  : (ask.value?.choices ?? []).filter((c) => !isOwn(c.label)).map((c) => ({ n: c.n - 1, label: withoutTag(labelOf(c)), about: '', best: isRecommended(labelOf(c)) })))
/** Whether subagents should share the work. What is left of the plan helps to decide. */
const aboutSubagents = computed(() => /^subagents?$/i.test(q.value?.header.trim() ?? ''))
const left = computed(() => limits.value.filter((l) => l.key === 'session' || l.key === 'week' || l.key === 'spend'))
watch(aboutSubagents, (yes) => { if (yes) void refreshUsage(60000) }, { immediate: true })
/** What a row says, for those who listen. */
const spoken = (r: Row): string => [r.label, r.best && 'Recommended', r.about].filter(Boolean).join(' ').replaceAll('`', '')
const plan = computed(() => !!ask.value && isPlan(ask.value))
const review = computed(() => !q.value && !!ask.value && isReview(ask.value))
const question = computed(() => q.value?.question ?? (review.value ? 'Send these answers?' : ask.value?.question ?? ''))
const title = computed(() => (q.value ? (list.value!.length > 1 ? 'Claude has some questions' : 'Claude asks') : plan.value ? 'Claude has a plan' : review.value ? 'Claude asks' : ask.value?.title ? `Claude asks for your permission: ${ask.value.title}` : 'Claude asks'))
const shown = computed(() => (q.value || plan.value ? [] : ask.value?.about ?? []))
/** The command is in the conversation in one piece. On the screen, long lines are broken. */
const command = computed(() => {
  const all = flat(shown.value.join(''))
  const i = all && items.value.findLast((i) => i.kind === 'tool' && i.tool.state === 'running' && i.tool.verb === 'Command' && all.includes(flat(i.tool.detail ?? i.tool.target)))
  return i && i.kind === 'tool' ? { text: i.tool.detail ?? i.tool.target, snippet: snippetOf(i.tool.detail ?? i.tool.target, i.tool.name === 'PowerShell' ? 'powershell' : 'sh') } : undefined
})
const about = computed(() => command.value?.text ?? shown.value.join('\n'))
const canWrite = computed(() => !!q.value || !!ask.value?.choices.some((c) => isOwn(c.label)) || (!!ask.value && !!refusal(ask.value)))
const hint = computed(() => (q.value ? (q.value.multi ? 'Add your own answer' : 'Or write your own answer') : plan.value ? 'Or say what to change in the plan' : 'Or say what Claude should do instead'))

const done = (a: Answer | undefined): boolean => !!a && (a.picks.length > 0 || !!a.own.trim())
const all = computed(() => answers.value.length > 0 && answers.value.every(done))
const only = computed(() => list.value?.length === 1)
/** One click is enough when there is one thing to choose. Otherwise the answers go out together. */
const needsSend = computed(() => !!q.value && (!only.value || q.value.multi))

function send(): void {
  const asked = questions.value
  if (!asked || !all.value) return
  void answer(asked.questions.map((x) => ({ ...x })), answers.value.map((a) => ({ picks: [...a.picks], own: a.own.trim() })), asked.single)
    // The same question can come again later, without these answers.
    .then((ok) => { if (ok && last === asked.id) last = '' })
}
function onward(): void {
  const next = answers.value.findIndex((a) => !done(a))
  if (next >= 0) at.value = next
  else if (at.value < answers.value.length - 1) at.value++
}
function take(row: Row): void {
  if (answering.value || early()) return
  if (!q.value) return void (ask.value && choose(ask.value, row.n + 1))
  const a = mine.value
  if (q.value.multi) a.picks = a.picks.includes(row.n) ? a.picks.filter((n) => n !== row.n) : [...a.picks, row.n]
  else {
    Object.assign(a, { picks: [row.n], own: '' })
    if (only.value) send()
    else onward()
  }
}
function write(): void {
  if (answering.value) return
  if (!q.value) {
    if (own.value.trim() && ask.value) void reply(ask.value, own.value.trim())
  } else if (only.value || all.value) send()
  else if (done(mine.value)) onward()
}
const text = computed({
  get: () => (q.value ? mine.value?.own ?? '' : own.value),
  set: (v) => {
    if (!q.value) own.value = v
    else {
      mine.value.own = v
      if (v.trim() && !q.value.multi) mine.value.picks = []
    }
  }
})

// ---- Keys. The card can appear while someone is typing, so for a moment it takes none. What only changes on Claude
// Code's screen, behind the questions here, does not count: a click would be lost for no reason. ----
let since = Date.now()
const early = (): boolean => Date.now() - since < 500
watch(() => (q.value ? questions.value?.id : ask.value?.question), () => { since = Date.now() })
function key(e: KeyboardEvent): void {
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
  const inText = (e.target as HTMLElement).tagName === 'TEXTAREA'
  const buttons = [...(el.value?.querySelectorAll<HTMLElement>('.pick') ?? [])]
  const here = buttons.indexOf(document.activeElement as HTMLElement)
  if (inText) {
    if (e.key === 'Enter' && !e.shiftKey) write()
    else if (e.key === 'ArrowUp' && !text.value) buttons.at(-1)?.focus()
    else return
  } else if (/^[1-9]$/.test(e.key) && rows.value[Number(e.key) - 1]) take(rows.value[Number(e.key) - 1])
  else if (e.key === 'ArrowDown') (buttons[here + 1] ?? el.value?.querySelector('textarea'))?.focus()
  else if (e.key === 'ArrowUp') buttons[Math.max(0, here - 1)]?.focus()
  // On a command, a link or another button, this key is for that.
  else if (e.key === 'Enter' && e.target === el.value && needsSend.value && all.value && !early()) send()
  else return
  e.preventDefault()
}
const box = ref<HTMLTextAreaElement>()
function grow(): void {
  if (!box.value) return
  box.value.style.height = 'auto'
  box.value.style.height = `${Math.min(box.value.scrollHeight, 140)}px`
}
watch([text, at], () => nextTick(grow))
/** For example what a command printed that Claude asked for. */
function add(more: string): boolean {
  if (!canWrite.value || answering.value || (q.value && !mine.value)) return false
  text.value = text.value.trim() ? `${text.value.trimEnd()}\n\n${more}` : more
  void nextTick(() => { box.value?.scrollIntoView({ block: 'nearest' }); box.value?.focus({ preventScroll: true }) })
  return true
}
onMounted(() => { composer.answer = add; el.value?.focus({ preventScroll: true }) })
// The card of the next agent can be there before this one goes.
onBeforeUnmount(() => { if (composer.answer === add) composer.answer = undefined })
</script>

<template>
  <section ref="el" class="card" tabindex="-1" :aria-label="title" :aria-busy="answering" @keydown="key">
    <header>
      <span class="dot needs" /><strong class="ellipsis">{{ title }}</strong>
      <button type="button" class="btn quiet" @click="useScreen(true)">Show Claude Code's screen</button>
    </header>

    <div v-if="list && list.length > 1" class="parts" role="tablist" aria-label="Questions">
      <button v-for="(x, i) in list" :key="i" type="button" role="tab" :aria-selected="i === at" :class="{ on: i === at }" @click="at = i"><Icon v-if="done(answers[i])" name="check" />{{ x.header || `Question ${i + 1}` }}</button>
    </div>

    <p v-if="!rows.length" class="dim wait" role="status">Reading what Claude asks…</p>
    <template v-else>
      <div v-if="about" class="what-for">
        <pre class="about mono"><Plain :text="about" /></pre>
        <button v-if="command" type="button" class="icon-btn" title="Copy this command" aria-label="Copy this command" @click="copy(command.text)"><Icon name="copy" /></button>
        <button v-if="command?.snippet" type="button" class="icon-btn" title="Run it yourself in a terminal" aria-label="Run it yourself" @click="offer(command.snippet, $event.currentTarget as Element, false)"><Icon name="terminal" /></button>
      </div>
      <div class="q"><Markdown :text="question" /><span v-if="q?.multi" class="dim">Choose one or more.</span></div>
      <p v-if="aboutSubagents" class="plan"><Icon name="warn" /><span>{{ account?.method === 'claude.ai' ? 'Subagents use more of your plan.' : 'Subagents use more tokens, so they cost more.' }}</span><template v-if="left.length"><span class="dim">Used so far:</span><Meter v-for="l in left" :key="l.key" :label="l.label" :used="l.used" /></template></p>
      <div class="rows" :role="q ? (q.multi ? 'group' : 'radiogroup') : 'group'" :aria-label="question">
        <div v-for="(r, i) in rows" :key="r.n + r.label" class="row" :class="{ on: q && mine?.picks.includes(r.n), off: answering }">
          <!-- It covers the whole row. What can be clicked in the text lies above it. -->
          <button type="button" class="pick" :role="q ? (q.multi ? 'checkbox' : 'radio') : undefined" :aria-label="spoken(r)" :aria-checked="q ? !!mine?.picks.includes(r.n) : undefined" :disabled="answering" @click="take(r)" />
          <span class="mark" :class="{ box: q?.multi }"><Icon v-if="q?.multi && mine?.picks.includes(r.n)" name="check" /><template v-else-if="!q?.multi">{{ i + 1 }}</template></span>
          <span class="what"><strong><Line v-if="q" :text="r.label" chooses /><template v-else>{{ r.label }}</template><span v-if="r.best" class="best">Recommended</span></strong><small v-if="r.about"><Line :text="r.about" /></small></span>
        </div>
      </div>
      <div v-if="canWrite" class="own">
        <textarea ref="box" v-model="text" rows="1" spellcheck="false" aria-label="Your own answer" :placeholder="hint" :disabled="answering" />
        <button v-if="!needsSend" type="button" class="round" :disabled="!text.trim() || answering" title="Send (Enter)" aria-label="Send your own answer" @click="write"><span v-if="answering" class="dot working" /><Icon v-else name="send" /></button>
      </div>
      <footer v-if="needsSend">
        <span class="dim">{{ only || all ? '' : `${answers.filter(done).length} of ${answers.length} answered` }}</span>
        <button v-if="!only && !all" type="button" class="btn" :disabled="!done(mine)" @click="onward">Next</button>
        <button v-else type="button" class="btn primary" :disabled="!all || answering" @click="send">{{ answering ? 'Sending…' : only ? 'Send answer' : 'Send answers' }}</button>
      </footer>
    </template>
  </section>
</template>

<style scoped>
.card { flex: 0 1 auto; display: flex; flex-direction: column; gap: 8px; min-height: 90px; width: calc(100% - 16px); max-width: 844px; max-height: 70%; margin: 0 auto 8px; padding: 8px; overflow-y: auto; outline: none; background: var(--raised); border: 1px solid color-mix(in srgb, var(--line) 50%, var(--needs)); border-radius: 12px; }
/* The card scrolls. Nothing in it gets squeezed, least of all the command someone says yes to. */
.card > * { flex: none; }
header { display: flex; align-items: center; gap: 8px; padding-left: 6px; }
header strong { flex: 1; font-weight: 600; color: var(--needs); }
.parts { display: flex; flex-wrap: wrap; gap: 4px; padding: 0 4px; }
.parts button { display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 10px; border-radius: 7px; color: var(--dim); }
.parts button:hover { background: var(--hover); }
.parts .on { background: var(--control); color: var(--strong); }
.parts svg { width: 13px; color: var(--green); }
.wait { padding: 4px 6px 8px; }
.what-for { display: flex; align-items: flex-start; gap: 2px; margin: 0 4px; padding-right: 4px; border-radius: 8px; background: var(--panel); }
.what-for .icon-btn { flex: none; margin-top: 4px; }
.about { flex: 1; min-width: 0; max-height: 180px; margin: 0; padding: 8px 10px; overflow: auto; font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.q { padding: 0 6px; color: var(--strong); user-select: text; }
.plan { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin: 0; padding: 0 6px; font-size: 12px; }
.plan svg { width: 14px; margin-right: -6px; color: var(--needs); }
.rows { display: grid; gap: 4px; }
.row { position: relative; display: flex; align-items: flex-start; gap: 10px; width: 100%; padding: 7px 10px; border: 1px solid var(--line); border-radius: 9px; }
.row:hover:not(.off) { background: var(--hover); }
.row.off { opacity: .6; }
.pick { position: absolute; inset: -1px; border-radius: inherit; }
.pick:focus-visible { outline: 2px solid var(--accent); outline-offset: -1px; }
.mark, .what { pointer-events: none; }
.what :deep(:is(a, .cmd, .path, .tip)) { position: relative; pointer-events: auto; }
.row.on { border-color: var(--accent); background: var(--selected); }
.mark { flex: none; display: grid; place-items: center; width: 18px; height: 18px; margin-top: 1px; border-radius: 5px; background: var(--control); color: var(--dim); font-size: 11px; font-variant-numeric: tabular-nums; }
.mark.box { background: none; border: 1.5px solid var(--dim); }
.on .mark { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.mark svg { width: 13px; }
.what { display: grid; min-width: 0; overflow-wrap: anywhere; }
.what strong { font-weight: 500; color: var(--strong); }
.what small { font-size: 12px; color: var(--dim); white-space: pre-line; }
.what :deep(code) { font-family: var(--mono); font-size: .92em; }
.what :deep(.cmd) { cursor: pointer; text-decoration: underline dotted color-mix(in srgb, currentColor 45%, transparent); text-underline-offset: 3px; }
.what :deep(:is(.cmd, .path):is(:hover, :focus-visible)) { color: var(--text); text-decoration-color: currentColor; }
.what :deep(a) { color: var(--accent); }
.what :deep(.tip) { display: inline-grid; place-items: center; width: 20px; height: 16px; margin: 0 1px 0 3px; border-radius: 5px; vertical-align: -3px; color: var(--dim); }
.what :deep(.tip:is(:hover, :focus-visible)) { background: var(--control); color: var(--strong); }
.what :deep(.tip svg) { width: 14px; }
.best { margin-left: 8px; padding: 1px 7px; border-radius: 6px; font-size: 11px; background: color-mix(in srgb, var(--green) 18%, transparent); color: var(--green); }
.own { display: flex; align-items: flex-end; gap: 4px; padding: 3px 3px 3px 10px; border: 1px solid var(--line); border-radius: 9px; background: var(--panel); }
.own:focus-within { border-color: color-mix(in srgb, var(--line) 45%, var(--accent)); }
textarea { flex: 1; min-width: 0; min-height: 28px; height: 28px; padding: 4px 2px; border: 0; background: none; resize: none; outline: none; line-height: 20px; }
.round { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; background: var(--accent); color: var(--on-accent); flex: none; }
.round:disabled { background: var(--control); color: var(--dim); }
footer { display: flex; align-items: center; justify-content: flex-end; gap: 10px; padding: 0 2px; }
</style>
