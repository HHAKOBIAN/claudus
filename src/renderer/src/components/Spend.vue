<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { tokenText } from '../../../shared/chat'
import { projectOf } from '../../../shared/sessions'
import { shareText, usdText, type ChatSpend, type Spend, type Sum } from '../../../shared/spend'
import { accountOf, limitsOf } from '../account'
import { current } from '../accounts'
import { ask, day, openFound } from '../archive'
import { fail, state } from '../store'
import AccountPick from './AccountPick.vue'
import Icon from './Icon.vue'
import Meter from './Meter.vue'
import Modal from './Modal.vue'

/** Which chats used how much of Claude, so that it is clear where a plan or the money goes. */
const HOUR = 3600000
const base = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p
/** Each account has limits of its own, so they are never added up. */
const who = ref(current.value)
const account = computed(() => accountOf(who.value))
const plan = computed(() => account.value?.method === 'claude.ai')
const limit = (key: string) => limitsOf(who.value).find((l) => l.key === key)
/** With a plan, these start when its limits did. */
const periods = computed(() => [
  { key: 'session', name: limit('session')?.resetsAt ? 'These 5 hours' : 'Last 5 hours', from: (limit('session')?.resetsAt ?? Date.now()) - 5 * HOUR },
  { key: 'week', name: limit('week')?.resetsAt ? 'This week' : 'Last 7 days', from: (limit('week')?.resetsAt ?? Date.now()) - 7 * 24 * HOUR },
  { key: 'month', name: '30 days', from: Date.now() - 30 * 24 * HOUR },
  { key: 'all', name: 'All', from: 0 }
])
const about = state.spendOf
const period = ref(about ? 'month' : plan.value || !account.value ? 'week' : 'month')
const meter = computed(() => limit(period.value))

const spend = shallowRef<Spend | null>(null)
const part = ref({ read: 0, of: 0 })
const busy = ref(true)
let last = 0
async function look(): Promise<void> {
  const mine = ++last
  busy.value = true
  part.value = { read: 0, of: 0 }
  try {
    const got = await ask((n) => window.api.spend(n, periods.value.find((p) => p.key === period.value)!.from, who.value), (p) => { if (mine === last) part.value = p })
    if (mine !== last || !got) return
    // The chat that this is about can be older than that.
    if (about && spend.value === null && period.value !== 'all' && !got.chats.some((c) => c.sessionId === about)) return void (period.value = 'all')
    const first = spend.value === null
    spend.value = got
    if (!first || !about) return
    open.value = new Set([about])
    every.value = got.chats.findIndex((c) => c.sessionId === about) >= SHOWN
    await nextTick()
    document.querySelector('.spend .row.open')?.scrollIntoView({ block: 'nearest' })
  } catch (e) {
    if (mine === last) fail(e)
  } finally {
    if (mine === last) busy.value = false
  }
}
watch([period, who], look)
onMounted(look)
onBeforeUnmount(() => last++)

const SHOWN = 12
const every = ref(false)
const open = ref(new Set<string>())
const turn = (id: string): void => { const next = new Set(open.value); if (!next.delete(id)) next.add(id); open.value = next }
const list = computed(() => (every.value ? spend.value?.chats ?? [] : (spend.value?.chats ?? []).slice(0, SHOWN)))
/** Without a known price, the tokens have to do. */
const size = (s: Sum): number => (spend.value?.usd ? s.usd : s.tokens)
const width = (n: number, all: number): string => `${all > 0 ? Math.max(n > 0 ? 1.5 : 0, (n / all) * 100) : 0}%`
const most = computed(() => Math.max(0, ...(spend.value?.chats ?? []).map(size)))
const KINDS: ['again' | 'fresh' | 'answers', string, string][] = [
  ['again', 'The chat so far', 'Claude reads all of it again for every answer'], ['fresh', 'New text', 'Your messages, files, and what the steps gave back'], ['answers', 'Answers', 'What Claude wrote and thought']
]
const subs = (n: number): string => (n === 1 ? '1 subagent' : `${n} subagents`)
/** What would have made this one smaller. */
function advice(c: ChatSpend): string {
  if (c.usd <= 0) return ''
  if (c.helped.usd > c.usd * 0.5) return `Its ${subs(c.helpers)} used most of it. They are faster, and each one reads what it needs by itself.`
  if (c.again > c.usd * 0.45) return 'Most of it was reading the long chat again. Start a new chat for the next task, or summarize this one.'
  return ''
}
</script>

<template>
  <Modal title="What each chat used" :width="780" @close="state.overlay === 'spend' && (state.overlay = null)">
    <div class="spend">
      <div class="when">
        <div class="tabs" role="group" aria-label="Time"><button v-for="p in periods" :key="p.key" :aria-pressed="period === p.key" @click="period = p.key">{{ p.name }}</button></div>
        <AccountPick v-model="who" />
        <Meter v-if="meter" :label="`Your plan, ${meter.label}`" :used="meter.used" />
      </div>
      <p v-if="busy && !spend" class="dim wait" role="status">Reading your chats{{ part.of ? `: ${part.read} of ${part.of} files` : '…' }}<span class="track"><i :style="{ width: width(part.read, part.of) }" /></span></p>
      <template v-else-if="spend">
        <p class="sum" :class="{ old: busy }" role="status"><strong>{{ spend.usd || !spend.unknown ? `≈ ${usdText(spend.usd)}` : tokenText(spend.tokens) }}</strong> <span class="dim">{{ spend.usd ? `at API prices, ${tokenText(spend.tokens)} tokens in ` : 'in ' }}{{ spend.chats.length === 1 ? '1 chat' : `${spend.chats.length} chats` }}{{ spend.models.length ? ` with ${spend.models.slice(0, 3).map((m) => `${m.name} (${shareText(size(m), size(spend!))})`).join(', ')}` : '' }}</span></p>
        <p v-if="plan" class="dim small">You don't pay this: it is included in your plan. It shows which chats use it up fastest.</p>
        <p v-if="!spend.chats.length" class="dim">Claude Code was not used on this computer in this time.</p>
        <ul :class="{ old: busy }">
          <li v-for="c in list" :key="c.sessionId" class="row" :class="{ open: open.has(c.sessionId) }">
            <button class="one" :aria-expanded="open.has(c.sessionId)" @click="turn(c.sessionId)">
              <Icon name="chevron" class="chev" />
              <span class="name"><strong class="ellipsis">{{ c.title || 'Chat without a name' }}</strong><small class="dim ellipsis">{{ [c.cwd && base(projectOf(c.cwd)), day(c.at), c.helpers && subs(c.helpers)].filter(Boolean).join(' · ') }}</small></span>
              <span class="bar"><i :style="{ width: width(size(c), most) }" /></span>
              <span class="share">{{ shareText(size(c), size(spend)) }}</span>
              <span class="usd dim">{{ c.usd ? usdText(c.usd) : tokenText(c.tokens) }}</span>
            </button>
            <div v-if="open.has(c.sessionId)" class="more">
              <h3>What it went into</h3>
              <div v-for="[k, name, what] in KINDS" :key="k" class="part"><span>{{ `${name} ` }}<small class="dim">{{ what }}</small></span><span class="bar"><i :style="{ width: width(c[k], c.usd) }" /></span><span class="share">{{ shareText(c[k], c.usd) }}</span><span class="usd dim">{{ usdText(c[k]) }}</span></div>
              <template v-if="c.models.length > 1 || c.subs.length">
                <h3>Models</h3>
                <div v-for="m in c.models" :key="m.name" class="part"><span>{{ m.name }}</span><span class="bar"><i :style="{ width: width(size(m), size(c)) }" /></span><span class="share">{{ shareText(size(m), size(c)) }}</span><span class="usd dim">{{ m.usd ? usdText(m.usd) : tokenText(m.tokens) }}</span></div>
              </template>
              <template v-if="c.subs.length">
                <h3>Subagents <span class="dim">{{ shareText(size(c.helped), size(c)) }} together</span></h3>
                <div v-for="(s, i) in c.subs" :key="i" class="part"><span class="ellipsis" :title="s.name">{{ s.name }}</span><span class="bar"><i :style="{ width: width(size(s), size(c)) }" /></span><span class="share">{{ shareText(size(s), size(c)) }}</span><span class="usd dim">{{ s.usd ? usdText(s.usd) : tokenText(s.tokens) }}</span></div>
                <p v-if="c.helpers > c.subs.length" class="dim small">and {{ c.helpers - c.subs.length }} more that used less</p>
              </template>
              <p class="end"><span class="dim">{{ advice(c) }}</span><button class="btn" @click="openFound(c.sessionId)">Open this chat</button></p>
            </div>
          </li>
        </ul>
        <button v-if="!every && spend.chats.length > SHOWN" class="link" @click="every = true">Show all {{ spend.chats.length }}</button>
        <p class="dim small foot">Counted from the chats on this computer, with Anthropic's prices of December 2026. Small requests in the background are not written down, so Claude Code's own count can be a little higher.{{ spend.unknown ? ` ${tokenText(spend.unknown)} tokens are from models without a known price.` : '' }}</p>
      </template>
    </div>
  </Modal>
</template>

<style scoped>
.spend { min-height: 300px; }
.when { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin-bottom: 14px; }
.tabs { display: flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--panel); }
.tabs button { height: 26px; padding: 0 12px; border-radius: 6px; color: var(--dim); }
.tabs button:hover { color: var(--strong); }
.tabs [aria-pressed='true'] { background: var(--control-hover); color: var(--strong); }
.wait { display: flex; align-items: center; gap: 12px; }
.track { width: 140px; height: 4px; border-radius: 2px; background: var(--control-hover); overflow: hidden; }
.track i { display: block; height: 100%; background: var(--accent); }
.sum strong { font-size: 20px; font-weight: 600; color: var(--strong); margin-right: 4px; }
.small { font-size: 12px; }
.old { opacity: .55; }
ul { margin: 12px -8px 6px; }
.row + .row { border-top: 1px solid var(--line); }
.one, .part { display: grid; grid-template-columns: minmax(0, 1fr) 150px 40px 62px; align-items: center; gap: 10px; }
.one { grid-template-columns: 12px minmax(0, 1fr) 150px 40px 62px; width: 100%; padding: 7px 8px; border-radius: 8px; }
.one:hover { background: var(--hover); }
.chev { width: 11px; color: var(--dim); }
.open .chev { transform: rotate(90deg); }
.name { display: grid; }
.name strong { font-weight: 500; color: var(--strong); }
.bar { height: 8px; }
.bar i { display: block; height: 100%; min-width: 0; border-radius: 0 4px 4px 0; background: var(--accent); }
.share { text-align: right; color: var(--strong); font-variant-numeric: tabular-nums; }
.usd { text-align: right; font-size: 12px; font-variant-numeric: tabular-nums; }
.more { padding: 0 8px 12px 30px; }
h3 { margin: 10px 0 3px; font-size: 12px; font-weight: 600; color: var(--strong); }
h3 span { font-weight: 400; margin-left: 4px; }
.part { min-height: 25px; font-size: 12px; }
.part small { margin-left: 5px; font-size: 12px; }
.part .bar { height: 5px; }
.part .bar i { opacity: .75; }
.end { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 12px; }
.link { color: var(--accent); }
.foot { margin-top: 12px; }
@media (max-width: 760px) { .part small { display: none; } .one { grid-template-columns: 12px minmax(0, 1fr) 90px 40px 62px; } .part { grid-template-columns: minmax(0, 1fr) 90px 40px 62px; } }
</style>
