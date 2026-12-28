<script setup lang="ts">
import { computed } from 'vue'
import { modelName, tokenText } from '../../../shared/chat'
import { bucketOf, canAttach, displayName, statusText } from '../../../shared/sessions'
import { EFFORTS, MODELS, type Session } from '../../../shared/types'
import { REMOTE } from '../words'
import { account, stats } from '../account'
import { canRemote, chat, chatting, mode, setMode, setRemote, showTerminal, submit, switching } from '../chat'
import { removeAgent, reviewChanges, state, stopAgent } from '../store'
import Icon from './Icon.vue'
import Menu from './Menu.vue'
import Meter from './Meter.vue'
import ViewOptions from './ViewOptions.vue'

const props = defineProps<{ s: Session }>()
const bucket = computed(() => bucketOf(props.s))
const mine = computed(() => canAttach(props.s))
const model = computed(() => stats.value?.model || modelName(chat.model))
const cap = (t: string): string => t[0].toUpperCase() + t.slice(1)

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
/** People with a plan don't pay per message, so a price would only confuse them. */
const cost = computed(() => (account.value?.method !== 'claude.ai' && stats.value?.cost ? `$${stats.value.cost.toFixed(2)}` : ''))
</script>

<template>
  <header class="head"><div class="bar">
    <span class="dot" :class="bucket" />
    <div class="who"><strong class="ellipsis">{{ displayName(s) }}</strong><span class="ellipsis" :class="bucket === 'needs' ? 'why' : 'dim'">{{ statusText(s) }}</span></div>

    <div class="facts">
      <button v-if="stats?.pr" class="fact link" :title="`Open ${stats.pr.kind} ${stats.pr.number} in the browser`" @click="openPr(stats.pr.url)">{{ stats.pr.kind }} {{ stats.pr.kind === 'MR' ? '!' : '#' }}{{ stats.pr.number }}<span v-if="stats.pr.state" class="dim">{{ stats.pr.state }}</span></button>

      <Menu v-if="mine && model" label="Model and effort">
        <template #button><span class="fact">{{ model }}<span v-if="stats?.effort" class="dim">{{ stats.effort }}</span><Icon name="down" /></span></template>
        <template #default="{ close }">
          <p class="dim">Model. Also becomes your default for new agents.</p>
          <button v-for="m in MODELS.filter(Boolean)" :key="m" class="entry" @click="close(), submit(`/model ${m}`)"><Icon v-if="model.toLowerCase().startsWith(m)" name="check" /><span v-else class="none" /><strong>{{ cap(m) }}</strong></button>
          <hr />
          <p class="dim">Effort: how long Claude thinks</p>
          <div class="levels"><button v-for="e in EFFORTS.filter(Boolean)" :key="e" class="btn" :class="{ primary: stats?.effort === e }" @click="close(), submit(`/effort ${e}`)">{{ cap(e) }}</button></div>
        </template>
      </Menu>
      <span v-else-if="model" class="fact still">{{ model }}</span>

      <Menu v-if="mine && modeName" label="When Claude asks you">
        <template #button><span class="fact">{{ modeName }}<Icon name="down" /></span></template>
        <template #default="{ close }">
          <button v-for="m in MODE_LIST" :key="m.key" class="entry" @click="close(), setMode(m.key)"><Icon v-if="mode === m.key" name="check" /><span v-else class="none" /><strong>{{ m.name }}</strong><small>{{ m.about }}</small></button>
        </template>
      </Menu>

      <Menu v-if="context || tokens" label="Context">
        <template #button><span class="fact"><Meter v-if="context" label="Context" :used="context.used" /><template v-else><span class="dim">Context</span>{{ tokenText(tokens) }}</template></span></template>
        <template #default="{ close }">
          <p>Context is what Claude remembers of this conversation.</p>
          <p class="dim">{{ tokenText(tokens) }}{{ context?.size ? ` of ${tokenText(context.size)}` : '' }} tokens used. When it is full, older messages are summarized.</p>
          <template v-if="mine">
            <button class="entry" @click="close(), submit('/compact')"><Icon name="tune" /><strong>Summarize now</strong><small>Frees up space, keeps the main points</small></button>
            <button class="entry" @click="close(), submit('/context all')"><Icon name="search" /><strong>See what fills it</strong></button>
          </template>
        </template>
      </Menu>
      <button v-if="mine && canRemote && s.remote !== undefined" class="fact" :class="{ on: s.remote }" role="switch" :aria-checked="!!s.remote" aria-label="Remote control" :disabled="switching" :title="REMOTE" @click="setRemote(!s.remote)"><Icon name="remote" />Remote<span class="dim">{{ switching ? '…' : s.remote ? 'on' : 'off' }}</span></button>
      <button v-if="s.remote" class="icon-btn small" title="Open this chat on claude.ai" aria-label="Open this chat on claude.ai" @click="openPr(s.remote)"><Icon name="out" /></button>
      <span v-if="cost" class="fact still" title="Estimated cost of this conversation">{{ cost }}</span>
    </div>

    <Menu v-if="chatting" label="What the chat shows">
      <template #button><span class="icon-btn"><Icon name="eye" /></span></template>
      <template #default><ViewOptions /></template>
    </Menu>
    <button v-if="state.git.changes.length" class="btn changed" title="Review the changes" :aria-label="`${state.git.changes.length} changed`" @click="reviewChanges"><Icon name="diff" />{{ state.git.changes.length }}<span class="word">changed</span></button>
    <button v-if="mine" class="icon-btn" :aria-pressed="!chatting" :title="chatting ? 'Show Claude Code\'s own screen' : 'Back to the chat'" :aria-label="chatting ? 'Show the terminal of this agent' : 'Show the chat'" @click="showTerminal(chatting)"><Icon :name="chatting ? 'terminal' : 'mention'" /></button>
    <button v-if="mine && bucket !== 'ended'" class="btn quiet" title="End this agent. Its conversation is kept." @click="stopAgent(s)">Stop agent</button>
    <button v-else-if="mine" class="btn quiet" title="Take it off the list. Its conversation is kept, and its worktree is deleted when nothing would be lost." @click="removeAgent(s)">Remove</button>
  </div></header>
</template>

<style scoped>
.head { border-bottom: 1px solid var(--line); flex: none; container-type: inline-size; }
.bar { display: flex; align-items: center; gap: 6px; padding: 6px 8px 6px 14px; min-height: 40px; }
.who { display: flex; align-items: baseline; gap: 8px; flex: 1 1 90px; min-width: 60px; margin-left: 3px; }
.who strong { font-weight: 600; color: var(--strong); flex: 0 1 auto; }
.who span { flex: 0 100 auto; font-size: 12px; }
.why { color: var(--needs); }
.facts { display: flex; align-items: center; flex: none; }
.fact { display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 7px; border-radius: 7px; font-size: 12px; white-space: nowrap; }
.fact:hover:not(.still) { background: var(--hover); }
.fact svg { width: 12px; color: var(--dim); }
.link { color: var(--accent); }
.fact.on svg { color: var(--green); }
.small { width: 24px; height: 26px; }
.small svg { width: 13px; }
.levels { display: flex; gap: 4px; padding: 4px 8px 6px; }
.levels .btn { padding: 0 8px; height: 26px; font-size: 12px; }
/* Not enough room for one row: the name and actions first, the facts underneath. */
@container (max-width: 700px) {
  .bar { flex-wrap: wrap; row-gap: 2px; }
  .who { flex-basis: calc(100% - 200px); }
  .facts { order: 3; flex: 1 1 auto; min-width: 0; margin-left: -7px; }
  .changed { order: 4; height: 26px; }
}
@container (max-width: 440px) { .facts :deep(.track), .fact .dim, .word { display: none; } }
</style>
