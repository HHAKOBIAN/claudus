<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { tokenText } from '../../../shared/chat'
import { bucketOf, canAttach, displayName, statusText } from '../../../shared/sessions'
import type { Session } from '../../../shared/types'
import { REMOTE } from '../words'
import { contextLimit } from '../../../shared/usage'
import { account, stats } from '../account'
import { tagOf } from '../accounts'
import { canRemote, chat, chatting, mode, pane, running, setMode, setRemote, showTerminal, submit, switching, tune } from '../chat'
import { tip } from '../keys'
import { began, endChat, groupIn, removeAgent, reviewChanges, state, stopAgent, subsOf } from '../store'
import Icon from './Icon.vue'
import Menu from './Menu.vue'
import Meter from './Meter.vue'
import ModelMenu from './ModelMenu.vue'
import ViewOptions from './ViewOptions.vue'

const props = defineProps<{ s: Session }>()
const bucket = computed(() => bucketOf(props.s))
/** As in the list. */
const group = computed(() => groupIn(props.s))
const mine = computed(() => canAttach(props.s))
const modelMenu = ref<InstanceType<typeof ModelMenu>>()
// Claude Code can ask something else about the model. The menu would be in front of the question.
watch(() => pane.value?.peek, (peek) => { if (peek) modelMenu.value?.close() })

const used = (id: string): void => void Object.assign(state, { spendOf: id, overlay: 'spend' })
const openPr = (url: string): void => void window.api.openLink(url)

const MODE_LIST = [
  { key: 'default', name: 'Manual', about: 'Asks before edits and most commands' },
  { key: 'acceptEdits', name: 'Accept edits', about: 'Edits files, asks before most commands' },
  { key: 'plan', name: 'Plan', about: 'Writes a plan and waits for your OK' },
  { key: 'auto', name: 'Auto', about: 'A second model reviews actions instead of asking you' }
]
const modeName = computed(() =>
  MODE_LIST.find((m) => m.key === mode.value)?.name ?? ({ manual: 'Manual', dontAsk: "Don't ask", bypassPermissions: 'No checks' } as Record<string, string>)[mode.value] ?? '')

const context = computed(() => stats.value?.context)
const tokens = computed(() => context.value?.tokens || chat.tokens)
const limit = computed(() => context.value && contextLimit(context.value))
/** People with a plan don't pay per message, so a price would only confuse them. */
const cost = computed(() => (account.value?.method !== 'claude.ai' && stats.value?.cost ? `$${stats.value.cost.toFixed(2)}` : ''))
</script>

<template>
  <header class="head"><div class="bar">
    <span class="dot" :class="group" />
    <div class="who"><strong class="ellipsis">{{ displayName(s) }}</strong><span v-if="tagOf(s.account)" class="holder" :title="`This chat runs with your account ${tagOf(s.account)}`">{{ tagOf(s.account) }}</span><span class="ellipsis" :class="group === 'needs' ? 'why' : 'dim'">{{ statusText(s, subsOf(s)) }}</span></div>

    <div class="facts">
      <button v-if="stats?.pr" class="fact link" :title="`Open ${stats.pr.kind} ${stats.pr.number} in the browser`" @click="openPr(stats.pr.url)">{{ stats.pr.kind }} {{ stats.pr.kind === 'MR' ? '!' : '#' }}{{ stats.pr.number }}<span v-if="stats.pr.state" class="dim">{{ stats.pr.state }}</span></button>

      <ModelMenu v-if="mine && running.name" ref="modelMenu" :key="s.id" :name="running.name" :model="running.model" :effort="running.effort" :levels="running.levels" :ultracode="running.ultracode" :can-ultracode="running.ultracode || !!running.model?.ultracode" :note="`${running.planner && stats?.model ? `${stats.model} is at work now. ` : ''}A new model reads the whole chat again, so the next answer is slower and uses more tokens. Model and effort are kept for your next chats, Max and Ultracode are not.`" @tune="tune" />
      <span v-else-if="running.name" class="fact still">{{ running.name }}</span>

      <Menu v-if="mine && modeName" label="When Claude asks you" :hint="tip('When Claude asks you', 'mode')" opens="mode">
        <template #button><span class="fact">{{ modeName }}<Icon name="down" /></span></template>
        <template #default="{ close }">
          <button v-for="m in MODE_LIST" :key="m.key" class="entry" @click="close(), setMode(m.key)"><Icon v-if="mode === m.key" name="check" /><span v-else class="none" /><strong>{{ m.name }}</strong><small>{{ m.about }}</small></button>
        </template>
      </Menu>

      <Menu v-if="context || tokens" label="Context" :hint="tip('Context', 'context')" opens="context">
        <template #button><span class="fact"><Meter v-if="context" label="Context" :used="context.used" /><template v-else><span class="dim">Context</span>{{ tokenText(tokens) }}</template></span></template>
        <template #default="{ close }">
          <p>Context is what Claude remembers of this conversation.</p>
          <p class="dim">{{ tokenText(tokens) }}{{ limit ? ` of ${tokenText(limit)}` : '' }} tokens used. When it is nearly full, Claude Code summarizes the older messages.</p>
          <p v-if="limit && context && limit < context.size" class="dim">The model could hold {{ tokenText(context.size) }}. Claude Code stops at {{ tokenText(limit) }}, because a shorter chat uses less of your plan.</p>
          <template v-if="mine">
            <button class="entry" @click="close(), submit('/compact')"><Icon name="tune" /><strong>Summarize now</strong><small>Frees up space, keeps the main points</small></button>
            <button class="entry" @click="close(), submit('/context all')"><Icon name="search" /><strong>See what fills it</strong></button>
          </template>
          <button v-if="s.sessionId" class="entry" @click="close(), used(s.sessionId)"><Icon name="bars" /><strong>What this chat used</strong><small>Tokens and what they are worth, with its subagents</small></button>
        </template>
      </Menu>
      <button v-if="mine && canRemote && s.remote !== undefined" class="fact" :class="{ on: s.remote }" role="switch" :aria-checked="!!s.remote" aria-label="Remote control" :disabled="switching" :title="tip(REMOTE, 'remote')" @click="setRemote(!s.remote)"><Icon name="remote" />Remote<span class="dim">{{ switching ? '…' : s.remote ? 'on' : 'off' }}</span></button>
      <button v-if="s.remote" class="icon-btn small" title="Open this chat on claude.ai" aria-label="Open this chat on claude.ai" @click="openPr(s.remote)"><Icon name="out" /></button>
      <span v-if="cost" class="fact still" title="Estimated cost of this conversation">{{ cost }}</span>
    </div>

    <Menu v-if="chatting" label="What the chat shows">
      <template #button><span class="icon-btn"><Icon name="eye" /></span></template>
      <template #default><ViewOptions /></template>
    </Menu>
    <button v-if="state.git.changes.length" class="btn changed" :title="tip('Review the changes', 'changes')" :aria-label="`${state.git.changes.length} changed`" @click="reviewChanges"><Icon name="diff" />{{ state.git.changes.length }}<span class="word">changed</span></button>
    <button v-else-if="state.git.committed" class="btn changed" :title="tip(`Review what was committed ${began ? 'since this chat began' : 'on this branch'}`, 'changes')" :aria-label="`${state.git.committed.files} committed`" @click="reviewChanges"><Icon name="diff" />{{ state.git.committed.files }}<span class="word">committed</span></button>
    <button v-if="mine" class="icon-btn" :aria-pressed="!chatting" :title="tip(chatting ? 'Show Claude Code\'s own screen' : 'Back to the chat', 'screen')" :aria-label="chatting ? 'Show the terminal of this agent' : 'Show the chat'" @click="showTerminal(chatting)"><Icon :name="chatting ? 'terminal' : 'mention'" /></button>
    <button v-if="bucket === 'ready' && s.kind !== 'past'" class="btn end" :class="{ quiet: group === 'working' }" :title="mine ? 'Moves this chat to Ended. The conversation is kept, and a message starts it again.' : 'Moves this chat to Ended here. It stays open where it runs.'" aria-label="Mark as ended" @click="endChat(s)"><Icon name="check" /><span class="word">Mark as ended</span></button>
    <button v-else-if="mine && bucket !== 'ended'" class="btn quiet" title="End this agent. Its conversation is kept." @click="stopAgent(s)">Stop agent</button>
    <button v-else-if="mine" class="btn quiet" title="Take it off the list. Its conversation is kept, and its worktree is deleted when nothing would be lost." @click="removeAgent(s)">Remove</button>
  </div></header>
</template>

<style scoped>
.head { border-bottom: 1px solid var(--line); flex: none; container-type: inline-size; }
.bar { display: flex; align-items: center; gap: 6px; padding: 6px 8px 6px 14px; min-height: 40px; }
.who { display: flex; align-items: baseline; gap: 8px; flex: 1 1 90px; min-width: 60px; margin-left: 3px; }
.who strong { font-weight: 600; color: var(--strong); flex: 0 1 auto; }
.who span { flex: 0 100 auto; font-size: 12px; }
.who .holder { flex: none; font-size: 11px; }
.why { color: var(--needs); }
.facts { display: flex; align-items: center; flex: none; }
.link { color: var(--accent); }
.small { width: 24px; height: 26px; }
.small svg { width: 13px; }
/* Not enough room for one row: the name and actions first, the facts underneath. */
@container (max-width: 700px) {
  .bar { flex-wrap: wrap; row-gap: 2px; }
  .who { flex-basis: calc(100% - 230px); }
  .facts { order: 3; flex: 1 1 auto; min-width: 0; margin-left: -7px; }
  .changed { order: 4; height: 26px; }
}
@container (max-width: 440px) { .facts :deep(.fact .track), .facts :deep(.fact .dim), .word { display: none; } }
</style>
