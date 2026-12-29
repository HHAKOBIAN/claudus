<script setup lang="ts">
import { computed, ref } from 'vue'
import { tokenText } from '../../../shared/chat'
import type { ContextGroup, ContextList, ContextReport } from '../../../shared/context'
import { canAttach } from '../../../shared/sessions'
import { newChat, submit } from '../chat'
import { selected, state } from '../store'
import Icon from './Icon.vue'

/** What fills the context, in place of the table that Claude Code draws for a terminal. newest: what it offers still fits. */
const props = defineProps<{ report: ContextReport; text: string; newest: boolean }>()
const GROUPS: { id: ContextGroup; name: string }[] = [
  { id: 'chat', name: 'This conversation' }, { id: 'tools', name: 'Tools and skills' }, { id: 'rules', name: 'Instructions' }, { id: 'other', name: 'Other' }
]
const sum = (list: { tokens: number }[]): number => list.reduce((n, p) => n + p.tokens, 0)
const share = (n: number): number => (n / props.report.size) * 100
const percent = (n: number): string => (share(n) > 0 && share(n) < 1 ? '<1%' : `${Math.round(share(n))}%`)
const groups = computed(() => GROUPS.flatMap((g) => {
  const parts = props.report.parts.filter((p) => p.group === g.id).sort((a, b) => b.tokens - a.tokens)
  return parts.length ? [{ ...g, parts, tokens: sum(parts) }] : []
}))
/** One line says it all. */
const alone = (g: { parts: { name: string; about: string }[] }): boolean => g.parts.length === 1 && !!g.parts[0].about && !listOf(g.parts[0].name)
const full = computed(() => Math.round(share(props.report.used)))
const free = computed(() => Math.max(0, props.report.size - props.report.used - props.report.buffer))
const room = computed(() => (full.value >= 90 ? 'It is nearly full. Claude Code will soon summarize the older messages.' : full.value >= 75 ? 'It is filling up.' : 'There is plenty of room.'))
const listOf = (name: string): ContextList | undefined => props.report.lists.find((l) => l.part.toLowerCase() === name.toLowerCase())
const count = (l: ContextList, which: 'now' | 'later'): number => l[which].reduce((n, e) => n + e.items.length, 0)
const says = (l: ContextList): string => [count(l, 'now') && `${count(l, 'now')} loaded`, count(l, 'later') && `${count(l, 'later')} more when needed`].filter(Boolean).join(', ')

/** Only what makes a difference, and what one can do about it. */
const advice = computed(() => {
  const out: { text: string; does: { name: string; run: () => void }[] }[] = []
  if (!props.newest || state.subagent || !selected.value || !canAttach(selected.value)) return out
  const chat = sum(props.report.parts.filter((p) => p.group === 'chat'))
  // The tools of Claude Code itself stay, whatever one does.
  const added = props.report.parts.filter((p) => p.group === 'tools' && !/^system/i.test(p.name))
  const top = props.report.lists.flatMap((l) => l.now).filter((e) => !/^(Built|From)/.test(e.name)).sort((a, b) => b.tokens - a.tokens)[0]
  if (share(chat) >= 40) out.push({
    text: 'Most of it is this conversation. For something new, a new chat is faster and uses less of your plan. To go on here, a summary frees up space.',
    does: [{ name: 'New chat', run: () => newChat() }, { name: 'Summarize now', run: () => void submit('/compact') }]
  })
  if (share(sum(added)) >= 5) out.push({
    text: `The tools and skills you added take ${tokenText(sum(added))} in every chat, before you write anything.${top ? ` The largest is ${top.name} with ${tokenText(top.tokens)}.` : ''} Turn off those you don't use.`,
    does: [{ name: 'Open Extensions', run: () => { state.overlay = 'extensions' } }]
  })
  return out
})
const raw = ref(false)
</script>

<template>
  <section class="context" aria-label="What fills the context">
    <header><h3>What fills the context</h3><button class="link" @click="raw = !raw">{{ raw ? 'Show the overview' : 'Show as text' }}</button></header>
    <pre v-if="raw">{{ text }}</pre>
    <template v-else>
      <p class="sum"><strong>{{ full }}% full</strong><span>{{ tokenText(report.used) }} of {{ tokenText(report.size) }} tokens. {{ room }}</span></p>
      <div class="track" role="img" :aria-label="`${groups.map((g) => `${g.name} ${percent(g.tokens)}`).join(', ')}, free ${percent(free)}`">
        <i v-for="g in groups" :key="g.id" :class="g.id" :style="{ width: `${share(g.tokens)}%` }" :title="`${g.name}: ${tokenText(g.tokens)}, ${percent(g.tokens)}`" />
        <i class="free" :title="`Free: ${tokenText(free)}, ${percent(free)}`" />
        <i v-if="report.buffer" class="buffer" :style="{ width: `${share(report.buffer)}%` }" :title="`Kept for the summary: ${tokenText(report.buffer)}, ${percent(report.buffer)}`" />
      </div>
      <p class="dim">Claude reads all of this again for each answer. A token is about four letters.</p>

      <div v-for="g in groups" :key="g.id" class="group">
        <p class="row top"><i class="key" :class="g.id" /><span class="what"><strong>{{ g.name }}</strong> <span v-if="alone(g)" class="dim">{{ g.parts[0].about }}</span></span><span class="n">{{ tokenText(g.tokens) }}</span><span class="n dim">{{ percent(g.tokens) }}</span></p>
        <component :is="listOf(p.name) ? 'details' : 'div'" v-for="p in alone(g) ? [] : g.parts" :key="p.name">
          <component :is="listOf(p.name) ? 'summary' : 'p'" class="row">
            <Icon v-if="listOf(p.name)" name="chevron" class="chev" /><span v-else />
            <span class="what"><span>{{ p.name }}</span> <span class="dim">{{ p.about }}{{ listOf(p.name) ? ` ${says(listOf(p.name)!)}.` : '' }}</span></span>
            <span class="n">{{ tokenText(p.tokens) }}</span><span class="n dim">{{ percent(p.tokens) }}</span>
          </component>
          <div v-if="listOf(p.name)" class="inside">
            <p v-for="e in listOf(p.name)!.now" :key="e.name" class="entry"><span class="names"><strong>{{ e.name }}</strong><span v-if="e.items.join() !== e.name" class="dim">{{ e.items.join(', ') }}</span></span><span class="n">{{ tokenText(e.tokens) }}</span></p>
            <p v-if="listOf(p.name)!.later.length" class="later"><strong>Loaded when needed</strong><span class="dim">Claude knows only their names until then, so they take almost no space: {{ listOf(p.name)!.later.map((e) => `${e.name} ${e.items.length}`).join(', ') }}.</span></p>
          </div>
        </component>
      </div>
      <div class="group">
        <p class="row top"><i class="key free" /><strong>Free</strong><span class="n">{{ tokenText(free) }}</span><span class="n dim">{{ percent(free) }}</span></p>
        <p v-if="report.buffer" class="row"><i class="key buffer" /><span class="what"><span>Kept for the summary</span> <span class="dim">When the rest is full, Claude Code uses this to summarize the older messages.</span></span><span class="n">{{ tokenText(report.buffer) }}</span><span class="n dim">{{ percent(report.buffer) }}</span></p>
      </div>

      <div v-if="advice.length" class="advice">
        <h4>What you can do</h4>
        <div v-for="a in advice" :key="a.text"><p>{{ a.text }}</p><button v-for="d in a.does" :key="d.name" class="btn" @click="d.run()">{{ d.name }}</button></div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.context { --chat: light-dark(#257de0, #338ced); --tools: light-dark(#f47230, #e76624); --rules: light-dark(#00b894, #00a888); display: grid; gap: 10px; padding: 14px 16px; border: 1px solid var(--line); border-radius: 12px; user-select: text; }
header, .sum { display: flex; align-items: baseline; gap: 10px; }
h3, h4, strong { margin: 0; font-size: inherit; font-weight: 600; color: var(--strong); }
h3 { flex: 1; }
.link { color: var(--accent); font-size: 12px; }
.sum { flex-wrap: wrap; }
.sum strong { font-size: 1.5em; }
.track { display: flex; gap: 2px; height: 8px; border-radius: 4px; overflow: hidden; }
.track i { min-width: 2px; }
.track .free { flex: 1; }
.chat { background: var(--chat); } .tools { background: var(--tools); } .rules { background: var(--rules); } .other { background: var(--faint); } .free { background: var(--control-hover); }
.buffer { background: repeating-linear-gradient(135deg, var(--faint) 0 1.5px, var(--control-hover) 1.5px 4px); }
.key { width: 9px; height: 9px; border-radius: 3px; justify-self: center; align-self: center; }
.row { display: grid; grid-template-columns: 14px minmax(0, 1fr) 52px 40px; align-items: baseline; gap: 8px; padding: 2px 0; }
.top { padding-top: 6px; border-top: 1px solid var(--line); }
.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
summary { list-style: none; border-radius: 6px; cursor: pointer; }
summary:hover { background: var(--hover); }
.chev { width: 12px; align-self: center; color: var(--dim); }
[open] > summary .chev { transform: rotate(90deg); }
.what > .dim, .inside, .later { font-size: .92em; }
.inside { display: grid; gap: 6px; margin: 4px 0 8px 22px; padding: 10px 12px; border-radius: 8px; background: var(--raised); }
.entry { display: flex; align-items: baseline; gap: 12px; }
.names, .later { display: grid; flex: 1; min-width: 0; overflow-wrap: anywhere; }
.advice { display: grid; gap: 10px; padding: 12px 14px; border-radius: 9px; background: var(--raised); }
.advice > div { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.advice p { flex: 1 1 260px; }
pre { margin: 0; font-family: var(--mono); font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--dim); }
</style>
