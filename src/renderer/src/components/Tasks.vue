<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { countText, share, timeText, worked, type Todo } from '../../../shared/progress'
import { atWork } from '../../../shared/sessions'
import { now } from '../account'
import { chat, working } from '../chat'
import { selected, state, subsOf } from '../store'
import Icon from './Icon.vue'

/** Claude's own list, with a bar for each task it works on. The others are one click away. */
const all = ref(localStorage.getItem('tasks') === 'all')
const list = ref<HTMLElement>()
function toggle(): void {
  all.value = !all.value
  localStorage.setItem('tasks', all.value ? 'all' : 'running')
  if (all.value) void nextTick(() => list.value?.querySelector('.in_progress')?.scrollIntoView({ block: 'nearest' }))
}

/** Claude can answer the person while its subagents go on with these tasks. */
const busy = computed(() => working.value || (!state.subagent && !!selected.value && atWork(subsOf(selected.value)) > 0))
const FEW = 3
const running = computed(() => chat.todos.filter((t) => t.state === 'in_progress'))
const done = computed(() => chat.todos.filter((t) => t.state === 'completed').length)
const next = computed(() => chat.todos.find((t) => t.state === 'pending'))
const shown = computed(() => (all.value ? chat.todos : running.value.slice(0, FEW)))
const hidden = computed(() => (all.value ? 0 : running.value.length - shown.value.length))
/** With very many tasks, single pieces would be too narrow to see. */
const pieces = computed(() => (chat.todos.length <= 30 ? chat.todos.map((t) => ({ state: t.state, share: share(t) })) : [{ state: 'in_progress', share: whole.value }]))
const whole = computed(() => chat.todos.reduce((sum, t) => sum + share(t), 0) / Math.max(1, chat.todos.length))

const percent = (n: number): string => `${Math.round(n * 1000) / 10}%`
/** What is written down goes up to the last step. While Claude works, the time since then counts too. */
const time = (t: Todo): string => (t.ms === undefined ? '' : timeText(t.ms + (t.state === 'in_progress' && busy.value ? worked(chat.at, now.value) : 0)))
const facts = (t: Todo): string => [t.state === 'in_progress' ? countText(t) : '', time(t)].filter(Boolean).join(' · ')
</script>

<template>
  <section class="tasks" :class="{ live: busy }" aria-label="Tasks">
    <button class="head" :aria-expanded="all" :title="all ? 'Show only what Claude works on' : 'Show all tasks'" @click="toggle">
      <Icon name="chevron" class="chev" :class="{ down: all }" />
      <span class="count">{{ done }} of {{ chat.todos.length }} done</span>
      <span class="pieces" role="progressbar" aria-label="All tasks" :aria-valuenow="Math.round(whole * 100)" aria-valuemin="0" aria-valuemax="100"><i v-for="(p, i) in pieces" :key="i" :class="p.state"><b :style="{ width: percent(p.share) }" /></i></span>
    </button>
    <p v-if="!shown.length && next" class="next ellipsis">Next: {{ next.text }}</p>
    <ul v-else ref="list">
      <li v-for="(t, i) in shown" :key="i" :class="t.state">
        <span class="mark" :class="{ turns: t.state === 'in_progress' && !t.steps }"><svg viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="6" />
          <path v-if="t.state === 'completed'" d="M5.2 8.3l2 2 3.7-4.4" />
          <circle v-else-if="t.state === 'in_progress'" class="arc" cx="8" cy="8" r="6" pathLength="100" :stroke-dasharray="`${t.steps ? Math.max(2, share(t) * 100) : 25} 100`" />
        </svg></span>
        <span class="name" :class="{ ellipsis: t.state !== 'in_progress' }" :title="t.text">{{ t.text }}</span>
        <span class="facts">{{ facts(t) }}</span>
        <template v-if="t.state === 'in_progress'">
          <span class="bar" :class="{ open: !t.steps }" role="progressbar" :aria-label="t.text" :aria-valuenow="t.steps ? Math.round(share(t) * 100) : undefined" aria-valuemin="0" aria-valuemax="100" :aria-valuetext="countText(t) || 'Working on it'"><b :style="t.steps ? { width: percent(share(t)) } : undefined" /></span>
          <span v-if="t.now" class="now ellipsis" :title="t.now">{{ t.now }}</span>
        </template>
      </li>
      <li v-if="hidden" class="rest"><button @click="toggle">and {{ hidden }} more at the same time</button></li>
    </ul>
  </section>
</template>

<style scoped>
/* In a low window the list gives its room to the message box, down to its first line. */
.tasks { flex: 0 1 auto; display: flex; flex-direction: column; min-height: 34px; overflow: hidden; width: calc(100% - 16px); max-width: 844px; margin: 0 auto 6px; border: 1px solid var(--line); border-radius: 11px; background: color-mix(in srgb, var(--panel) 45%, var(--raised)); font-size: 12px; container-type: inline-size; }
.head { display: flex; align-items: center; gap: 8px; flex: none; width: 100%; height: 32px; padding: 0 13px 0 9px; border-radius: 10px; }
.head:hover .count, .head:hover .chev { color: var(--strong); }
.chev { width: 12px; height: 12px; flex: none; color: var(--dim); transition: transform .15s; }
.chev.down { transform: rotate(90deg); }
.count { color: var(--dim); white-space: nowrap; font-variant-numeric: tabular-nums; }
.pieces { display: flex; gap: 3px; flex: 1; min-width: 0; margin-left: 6px; }
.pieces i { flex: 1; min-width: 2px; height: 5px; border-radius: 3px; overflow: hidden; background: var(--control-hover); }
.pieces b { display: block; height: 100%; border-radius: 3px; background: var(--accent); transition: width .6s cubic-bezier(.2, .8, .2, 1); }
.pieces .completed b { background: var(--green); }
/* It has been started, also when nothing is counted yet. */
.pieces .in_progress { background: color-mix(in srgb, var(--control-hover) 62%, var(--accent)); }

ul { display: grid; gap: 9px; min-height: 0; max-height: min(36vh, 250px); overflow-y: auto; padding: 2px 13px 11px 9px; }
li { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; align-items: center; column-gap: 8px; color: var(--dim); }
.next { padding: 0 13px 10px 33px; color: var(--dim); }
.mark, .mark svg { display: block; width: 15px; height: 15px; }
.mark { fill: none; stroke: var(--control-hover); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; align-self: start; margin-top: 1px; }
.completed .mark { stroke: var(--green); stroke-width: 1.6; }
.completed .mark circle { fill: color-mix(in srgb, transparent 84%, var(--green)); stroke: none; }
.arc { stroke: var(--accent); transform: rotate(-90deg); transform-origin: 50% 50%; transition: stroke-dasharray .6s cubic-bezier(.2, .8, .2, 1); }
/* What is around the picture turns, and nothing in it: the graphics card does that alone, without drawing the window again each time. */
.live .turns { animation: turn 1.4s linear infinite; }
.in_progress .name { color: var(--strong); font-weight: 500; overflow-wrap: anywhere; }
.facts { white-space: nowrap; font-variant-numeric: tabular-nums; }
.in_progress .facts { color: var(--text); align-self: start; }
.bar { position: relative; grid-column: 2 / 4; height: 7px; margin-top: 6px; border-radius: 4px; overflow: hidden; background: var(--control-hover); }
.bar b { position: relative; display: block; height: 100%; min-width: 7px; border-radius: 4px; overflow: hidden; background: linear-gradient(90deg, color-mix(in srgb, var(--accent) 72%, var(--violet)), var(--accent)); transition: width .6s cubic-bezier(.2, .8, .2, 1); }
.live .bar:not(.open) b::after { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, #fff5, transparent); animation: shine 2.2s ease-in-out infinite; }
/* Nobody can say how much there is, so it only shows that something happens. At rest it is empty, or it would look like a share. */
.bar.open b { width: 28%; }
.tasks:not(.live) .bar.open b, .tasks:not(.live) .turns .arc { visibility: hidden; }
.live .bar.open b { animation: slide 1.9s ease-in-out infinite alternate; }
.now { grid-column: 2 / 4; margin-top: 4px; color: var(--dim); }
.rest { display: block; padding-left: 24px; }
.rest button:hover { color: var(--text); }
@container (max-width: 420px) {
  .in_progress .facts { grid-column: 2 / 4; }
}
@keyframes turn { to { transform: rotate(1turn); } }
@keyframes shine { from { transform: translateX(-100%); } 60%, to { transform: translateX(100%); } }
@keyframes slide { from { transform: translateX(0); } to { transform: translateX(257%); } }
@media (prefers-reduced-motion: reduce) {
  .live .turns, .live .bar b, .live .bar:not(.open) b::after { animation: none; }
  .bar b, .pieces b, .arc { transition: none; }
}
</style>
