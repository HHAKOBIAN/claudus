<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { atWork, displayName, keyOf, needText, projectOf } from '../../../shared/sessions'
import type { Bucket, Session, Subagent } from '../../../shared/types'
import { now } from '../account'
import { profileOf, several, tagOf } from '../accounts'
import { act } from '../actions'
import { unsent } from '../chat'
import { chordOf, holding, keyText, tip } from '../keys'
import { roam } from '../menus'
import { pathMenu } from '../paths'
import { extensions } from '../settings'
import { closePane, elsewhere, endChat, forgetFolder, groupIn, inProject, joined, listed, listOrder, openFolder, openSubagent, project, select, state, subsOf } from '../store'
import { openWindow } from '../windows'
import BreakCard from './BreakCard.vue'
import Icon from './Icon.vue'

const TITLES: Record<Bucket, string> = { needs: 'Needs you', working: 'Working', ready: 'Ready', ended: 'Ended' }
const ABOUT: Record<Bucket, string> = {
  needs: 'Waiting for your answer, or stopped because of an error', working: 'Busy with your task', ready: 'Finished its turn. Send the next message, or mark it as ended', ended: 'Done or stopped. Send a message to start it again'
}
const base = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p
const find = ref('')
const matches = (s: Session): boolean => `${displayName(s)} ${s.cwd}`.toLowerCase().includes(find.value.trim().toLowerCase())
type Part = 'here' | 'others'
const showEnded = ref<Record<Part, boolean>>({ here: false, others: false })
function part(id: Part, title: string, mine: (cwd: string) => boolean) {
  const list = listed.value.filter((s) => mine(s.cwd) && matches(s))
  return {
    id, title,
    extras: state.panes.filter((p) => !p.agent && !joined.value.has(p.id) && mine(p.root)),
    // Answers that nobody has read come first.
    groups: (Object.keys(TITLES) as Bucket[]).map((b) => ({ bucket: b, list: list.filter((s) => groupIn(s) === b).sort((x, y) => Number(!!y.unread) - Number(!!x.unread)) })).filter((g) => g.list.length)
  }
}
/** The agents of the open project come first, those of all other projects under them. */
const parts = computed(() => {
  if (!project.value) return [part('here', '', () => true)]
  if (state.only) return [part('here', base(project.value), inProject)]
  const others = part('others', 'Other projects', (cwd) => !inProject(cwd))
  return [part('here', base(project.value), inProject), ...(others.groups.length || others.extras.length ? [others] : [])]
})
const isOpen = (id: Part, b: Bucket, list: Session[]): boolean => b !== 'ended' || showEnded.value[id] || !!find.value || list.some((s) => keyOf(s) === state.selected)
/** A chat that is still starting is on screen through the terminal that starts it. */
const isShown = (s: Session): boolean => (state.activeExtra ? joined.value.get(state.activeExtra) : state.selected) === keyOf(s)
/** What the shortcuts for the next chat, the one before and the first nine go by. */
watch(() => parts.value.flatMap((p) => p.groups.filter((g) => isOpen(p.id, g.bucket, g.list)).flatMap((g) => g.list.map(keyOf))), (all) => (listOrder.value = all), { immediate: true })
/** The number of a chat, if it is one of the first nine. */
const digit = (s: Session): number => { const at = listOrder.value.indexOf(keyOf(s)); return at < 9 ? at + 1 : 0 }
const shortcut = (s: Session): string => (digit(s) && chordOf('chat') ? `\n${keyText('chat').replace('1–9', String(digit(s)))}` : '')
const listEl = ref<HTMLElement>()
const asks = computed(() => extensions.value.filter((e) => e.error || e.asks.length).length)

const minutes = (t: number): number => Math.max(0, Math.floor((now.value - t) / 60000))
function age(t: number): string {
  const m = minutes(t)
  return m < 1 ? 'now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`
}
const worktree = (s: Session): string => s.cwd.slice(projectOf(s.cwd).length).split(/[\\/]/).slice(3).join('/')
const place = (s: Session): string => [base(projectOf(s.cwd)), worktree(s)].filter(Boolean).join(' / ')
/** The project's name is above its own agents already, so those only say where in it they work. */
function where(s: Session, id: Part): string {
  const at = id === 'here' && projectOf(s.cwd) === project.value ? worktree(s) : place(s)
  return s.kind === 'interactive' ? [at, 'in a terminal or editor'].filter(Boolean).join(', ') : at
}
// ---- Subagents, as a tree under the chat they work for ----
/** Opened or closed by hand. Until then the tree is open while a subagent works. */
const shownBy = ref<Record<string, boolean>>({})
const everyOne = ref<Record<string, boolean>>({})
const treeOpen = (s: Session): boolean => shownBy.value[keyOf(s)] ?? (atWork(subsOf(s)) > 0 || (state.selected === keyOf(s) && !!state.subagent))
const KEEP = 6
function tree(s: Session): { rows: { sub: Subagent; depth: number }[]; more: number } {
  const all = subsOf(s)
  const ids = new Set(all.map((a) => a.id))
  const under = new Map<string, Subagent[]>()
  for (const a of all) {
    const p = ids.has(a.parent) ? a.parent : ''
    under.set(p, [...(under.get(p) ?? []), a])
  }
  const alive = (a: Subagent): boolean => a.working || (under.get(a.id) ?? []).some(alive)
  const rows: { sub: Subagent; depth: number }[] = []
  let more = 0
  const add = (list: Subagent[], depth: number): void => {
    // Those at work first, then the latest. A long job can have hundreds.
    const sorted = [...list].sort((a, b) => Number(alive(b)) - Number(alive(a)) || b.at - a.at)
    sorted.forEach((sub, i) => {
      if (!everyOne.value[keyOf(s)] && i >= KEEP && !alive(sub) && sub.id !== state.subagent) return void more++
      rows.push({ sub, depth })
      if (depth < 8) add(under.get(sub.id) ?? [], depth + 1)
    })
  }
  add(under.get('') ?? [], 0)
  return { rows, more }
}
/** An agent that is not in the list needs you. */
const hidden = computed(() => state.only && elsewhere.value.some((s) => groupIn(s) === 'needs'))

/** What it does, what it asks, or how its new answer begins. */
function news(s: Session, b: Bucket): { text: string; count?: string } | undefined {
  if (s.unread) return { text: s.unread.text || (s.unread.failed ? needText(s) : 'Has a new answer') }
  if (b === 'needs') return { text: s.doing?.text ?? needText(s) }
  // The line about its subagents says who works for a chat whose own turn is over.
  if (b !== 'working') return undefined
  return s.doing && { text: s.doing.text, count: s.doing.total ? `${s.doing.done} of ${s.doing.total}` : undefined }
}
const ago = (t: number): string => (age(t) === 'now' ? 'just now' : `${age(t)} ago`)
const about = (s: Session, b: Bucket): string => [
  news(s, b)?.text, b === 'needs' && s.doing && needText(s), s.cwd, `Started ${ago(s.startedAt)}`, s.unread && `${s.unread.failed ? 'Failed' : 'Finished'} ${ago(s.unread.at)}`,
  several.value && `Account: ${profileOf(s.account)?.name}`
].filter(Boolean).join('\n') + shortcut(s)
</script>

<template>
  <nav class="agents island" aria-label="Agents">
    <div class="top">
      <div class="first"><button class="btn new" :title="tip('New chat', 'new-chat')" @click="act('new-chat')"><Icon name="plus" />New chat</button><button class="btn find" :title="tip('Search in all chats', 'search')" aria-label="Search in all chats" @click="act('search')"><Icon name="search" /></button></div>
      <div v-if="project && (elsewhere.length || state.only)" class="scope" role="group" aria-label="Agents in this list">
        <button :aria-pressed="state.only" :title="`Only agents and subagents of ${base(project)}`" @click="state.only = true">This project</button>
        <button :aria-pressed="!state.only" :title="hidden ? 'An agent of another project needs you' : 'This project first, the others under it'" @click="state.only = false">All projects<span v-if="hidden" class="dot needs" /></button>
      </div>
      <input v-if="listed.length > 8" v-model="find" type="text" placeholder="Find an agent" aria-label="Find an agent" />
    </div>
    <div ref="listEl" class="scroll" @keydown="roam($event, listEl, '.main, .subs, .tree button, h3 button')">
      <p v-if="state.error" class="note">{{ state.error }}</p>
      <p v-else-if="state.loaded && !state.sessions.length && !state.panes.some((p) => !p.agent) && !project" class="note">No chats running. Start one, or open a folder to see its earlier chats.</p>

      <div v-for="part in parts" :key="part.id" class="part" :role="part.title ? 'group' : undefined" :aria-label="part.title || undefined">
        <h2 v-if="part.title" :title="part.id === 'here' ? project! : 'Agents that work in other folders'"><Icon v-if="part.id === 'here'" name="files" /><span class="ellipsis">{{ part.title }}</span></h2>
        <p v-if="part.id === 'here' && part.title && !find && !part.groups.length && !part.extras.length" class="note">No agents here yet. Send a message to start one.</p>

        <div v-for="p in part.extras" :key="p.id" class="row" :class="{ on: state.activeExtra === p.id }">
          <button class="main" @click="state.activeExtra = p.id">
            <span class="dot" /><span class="body"><span class="ellipsis name">{{ p.title }}</span><span class="ellipsis dim">{{ base(p.root) }}</span></span>
          </button>
          <button class="icon-btn act" aria-label="Close" title="Close" @click="closePane(p.id)"><Icon name="close" /></button>
        </div>

        <section v-for="g in part.groups" :key="g.bucket">
          <h3 v-if="g.bucket !== 'ended'" :class="g.bucket" :title="ABOUT[g.bucket]">{{ TITLES[g.bucket] }} <span>{{ g.list.length }}</span></h3>
          <h3 v-else><button :aria-expanded="isOpen(part.id, g.bucket, g.list)" :title="ABOUT.ended" @click="showEnded[part.id] = !showEnded[part.id]">{{ TITLES.ended }} <span>{{ g.list.length }}</span><Icon name="chevron" class="chev" :class="{ down: isOpen(part.id, g.bucket, g.list) }" /></button></h3>
          <template v-if="isOpen(part.id, g.bucket, g.list)">
            <div v-for="s in g.list" :key="keyOf(s)" class="row" :class="{ on: isShown(s) }">
              <button class="main" :title="about(s, g.bucket)" @click="select(keyOf(s))" @contextmenu="pathMenu($event, s.cwd, { cwd: s.cwd, agent: keyOf(s) })">
                <span class="dot" :class="g.bucket" />
                <span class="body">
                  <span class="ellipsis name" :class="{ fresh: s.unread }">{{ displayName(s) }}</span>
                  <span v-if="news(s, g.bucket)" class="news" :class="{ why: g.bucket === 'needs' }"><span class="ellipsis">{{ news(s, g.bucket)!.text }}</span><span v-if="news(s, g.bucket)!.count" class="steps">{{ news(s, g.bucket)!.count }}</span></span>
                  <span v-if="where(s, part.id) && (!news(s, g.bucket) || part.id === 'others')" class="ellipsis dim">{{ where(s, part.id) }}</span>
                </span>
                <span v-if="unsent(keyOf(s)) && !isShown(s)" class="draft" role="img" aria-label="Unsent message" title="You wrote a message here that is not sent"><Icon name="pencil" /></span>
                <span v-if="tagOf(s.account)" class="holder">{{ tagOf(s.account) }}</span><kbd v-if="holding && digit(s)">{{ digit(s) }}</kbd><span v-else-if="s.unread" class="age late" :aria-label="`${s.unread.failed ? 'Failed' : 'New answer'}, ${ago(s.unread.at)}`">{{ age(s.unread.at) }}</span><span v-else class="age dim">{{ age(s.startedAt) }}</span>
              </button>
              <button v-if="g.bucket === 'ready'" class="icon-btn act high" title="Mark as ended. The conversation is kept." :aria-label="`Mark ${displayName(s)} as ended`" @click="endChat(s)"><Icon name="check" /></button>
              <button v-if="subsOf(s).length" class="subs" :aria-expanded="treeOpen(s)" @click="shownBy[keyOf(s)] = !treeOpen(s)"><Icon name="chevron" class="chev" :class="{ down: treeOpen(s) }" /><span class="ellipsis">{{ subsOf(s).length === 1 ? '1 subagent' : `${subsOf(s).length} subagents` }}{{ atWork(subsOf(s)) ? `, ${atWork(subsOf(s))} working` : '' }}</span></button>
              <ul v-if="subsOf(s).length && treeOpen(s)" class="tree" :aria-label="`Subagents of ${displayName(s)}`">
                <li v-for="{ sub, depth } in tree(s).rows" :key="sub.id" :style="{ paddingLeft: `${depth * 13}px` }">
                  <button :class="{ on: state.selected === keyOf(s) && state.subagent === sub.id, done: !sub.working }" :title="[sub.name, sub.type, sub.working ? 'Working' : 'Finished'].filter(Boolean).join('\n')" @click="openSubagent(keyOf(s), sub.id)"><span class="dot" :class="sub.working ? 'working' : 'ready'" /><span class="ellipsis">{{ sub.name }}</span></button>
                </li>
                <li v-if="tree(s).more"><button class="dim" @click="everyOne[keyOf(s)] = true">Show {{ tree(s).more }} more</button></li>
              </ul>
            </div>
          </template>
        </section>
      </div>

      <section class="part">
        <h3>Folders</h3>
        <div v-for="f in state.folders" :key="f" class="row" :class="{ on: !state.activeExtra && !state.selected && state.folder === f }">
          <button class="main one" :title="f" @click="openFolder(f)" @contextmenu="pathMenu($event, f, { cwd: f })"><Icon name="files" /><span class="ellipsis">{{ base(f) }}</span><span v-if="unsent(`new:${f}`) && (state.selected || state.folder !== f)" class="draft" role="img" aria-label="Unsent message" title="You wrote a message for a new chat here that is not sent"><Icon name="pencil" /></span></button>
          <button class="icon-btn act next" title="Open in a new window" :aria-label="`Open ${base(f)} in a new window`" @click="openWindow(f)"><Icon name="window" /></button>
          <button class="icon-btn act" title="Take off the list. The folder itself stays." :aria-label="`Take ${base(f)} off the list`" @click="forgetFolder(f)"><Icon name="close" /></button>
        </div>
        <button class="main one dim" :title="tip('Open a folder', 'open-folder')" @click="act('open-folder')"><Icon name="plus" /><span>Open folder…</span></button>
      </section>
    </div>
    <BreakCard />
    <footer>
      <button :title="tip('Extensions', 'extensions')" @click="act('extensions')"><Icon name="puzzle" />Extensions<span v-if="asks" class="count">{{ asks }}</span></button>
      <button :title="tip('Settings', 'settings')" @click="act('settings')"><Icon name="settings" />Settings</button>
      <button :title="tip('Help', 'help')" @click="act('help')"><Icon name="help" />Help</button>
    </footer>
  </nav>
</template>

<style scoped>
.agents { display: flex; flex-direction: column; }
.top { display: grid; gap: 6px; padding: 8px 8px 2px; }
.first { display: flex; gap: 6px; }
.new { flex: 1; }
.find { width: 32px; padding: 0; color: var(--dim); }
.scope { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; padding: 2px; border-radius: 8px; background: var(--control); }
.scope button { display: flex; align-items: center; justify-content: center; gap: 6px; height: 24px; border-radius: 6px; font-size: 12px; color: var(--dim); white-space: nowrap; overflow: hidden; }
.scope button:hover { color: var(--strong); }
.scope [aria-pressed='true'] { background: var(--panel); color: var(--strong); }
.scroll { overflow-y: auto; flex: 1; padding: 0 6px 10px; }
.part + .part { margin-top: 10px; border-top: 1px solid var(--line); }
h2 { display: flex; align-items: center; gap: 8px; padding: 11px 8px 0; font-weight: 600; color: var(--strong); }
h2 + section h3 { padding-top: 7px; }
h3 { padding: 12px 8px 4px; font-size: 12px; color: var(--dim); }
h3 span { opacity: .75; margin-left: 3px; }
h3 button { display: inline-flex; align-items: center; gap: 4px; }
h3.needs { color: var(--needs); }
.chev { width: 11px; }
.down { transform: rotate(90deg); }
.note { padding: 8px; color: var(--dim); overflow-wrap: anywhere; user-select: text; }
.row { position: relative; border-radius: 8px; }
.row:hover { background: var(--hover); }
.row.on { background: var(--selected); }
.main { display: flex; gap: 9px; width: 100%; padding: 6px 8px; border-radius: 8px; align-items: flex-start; }
.main.one { align-items: center; }
.main .dot { margin-top: 6px; }
.body { display: grid; flex: 1; min-width: 0; font-size: 12px; }
.name { font-size: 13px; color: var(--strong); }
.fresh { font-weight: 600; }
.draft { flex: none; height: 19px; color: var(--accent); }
.draft svg { width: 13px; height: 19px; }
.news { display: flex; gap: 6px; min-width: 0; color: var(--text); }
.steps { flex: none; font-variant-numeric: tabular-nums; }
.news.why { color: var(--needs); }
.main kbd { flex: none; height: 19px; line-height: 15px; color: var(--strong); background: var(--control-hover); }
.age { font-size: 12px; line-height: 19px; font-variant-numeric: tabular-nums; }
.late { font-weight: 600; color: var(--green); }
.needs ~ .late { color: var(--needs); }
.subs { display: flex; align-items: center; gap: 5px; max-width: 100%; height: 22px; padding: 0 8px 3px 24px; font-size: 12px; color: var(--dim); }
.subs:hover { color: var(--text); }
.tree { margin-left: 29px; padding: 0 4px 5px 0; border-left: 1px solid var(--line); }
.tree button { display: flex; align-items: center; gap: 7px; width: 100%; height: 23px; padding: 0 7px; border-radius: 6px; font-size: 12px; }
.tree button:hover, .tree .on { background: var(--hover); color: var(--strong); }
.tree .done { color: var(--dim); }
.tree .dot { width: 6px; height: 6px; }
.act { position: absolute; right: 3px; top: 50%; transform: translateY(-50%); opacity: 0; background: var(--hover); }
.act.next { right: 31px; }
.act.high { top: 3px; height: 24px; transform: none; }
.row:hover .act, .act:focus-visible { opacity: 1; }
footer { display: grid; padding: 6px; border-top: 1px solid var(--line); }
footer button { display: flex; align-items: center; gap: 9px; height: 28px; padding: 0 8px; border-radius: 7px; color: var(--dim); }
footer button:hover { background: var(--hover); color: var(--strong); }
.count { margin-left: auto; min-width: 18px; padding: 0 5px; border-radius: 9px; text-align: center; font-size: 12px; background: var(--needs-soft); color: var(--needs); }
</style>
