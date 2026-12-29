<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { canAttach, isAsking, waitingText } from '../../../shared/sessions'
import { canReturn, inChat, useScreen } from '../ask'
import { blank, chat, chatting, closeScreen, composer, pane as agentPane, retry, showTerminal } from '../chat'
import { inFront, sharing } from '../docs'
import { settings } from '../settings'
import { activePane, attach, closePane, focusPane, openClaude, reattach, selected, starting, state, subagent } from '../store'
import { account } from '../account'
import AskCard from './AskCard.vue'
import Chat from './Chat.vue'
import Composer from './Composer.vue'
import ConvHeader from './ConvHeader.vue'
import FileTabs from './FileTabs.vue'
import Home from './Home.vue'
import Icon from './Icon.vue'
import NewChat from './NewChat.vue'
import TerminalView from './TerminalView.vue'

const pane = computed(() => activePane.value)
const asks = computed(() => !!selected.value && canAttach(selected.value) && isAsking(selected.value))
/**
 * full: Claude Code's own screen. dock: that screen under the chat, for a screen like /context, or a question that
 * can't be shown in the chat.
 * hidden: it still runs behind the chat and passes messages on.
 */
const place = computed(() => {
  if (starting.value) return 'hidden'
  if (!chatting.value) return 'full'
  if (state.subagent) return 'hidden'
  return (asks.value && !inChat.value) || agentPane.value?.peek ? 'dock' : 'hidden'
})
// An agent that starts to wait needs its live screen, even if it was only being read.
watch(asks, (now) => { if (now && selected.value) attach(selected.value) }, { immediate: true })
watch(place, focusHere)
// It was behind a file.
watch(inFront, (hidden) => { if (!hidden) void nextTick(focusHere) })
const card = ref<InstanceType<typeof AskCard>>()
function focusHere(): void {
  if (place.value !== 'hidden') return void (pane.value && focusPane(pane.value.id))
  if (card.value) (card.value.$el as HTMLElement).focus({ preventScroll: true })
  else composer.focus()
}
const next = computed(() => chat.todos.find((t) => t.state === 'in_progress') ?? chat.todos.find((t) => t.state === 'pending'))
const done = computed(() => chat.todos.filter((t) => t.state === 'completed').length)
/** A screen such as /usage, which only has to be closed. */
const screenOpen = computed(() => !asks.value || selected.value?.waitingFor === 'dialog open')
/** What a new chat needs first: Claude Code itself, and someone signed in. */
const ready = computed(() => blank.value && !state.error && (!account.value || account.value.signedIn))
const name = computed(() => (pane.value && !pane.value.agent ? pane.value.title : ''))
</script>

<template>
  <main class="island conv" aria-label="Conversation">
    <FileTabs v-if="sharing" />
    <ConvHeader v-if="selected && !state.activeExtra" :s="selected" />
    <header v-else-if="name && !starting" class="plain"><strong class="ellipsis">{{ name }}</strong></header>

    <div v-if="chatting && state.subagent" class="sub">
      <button class="btn" @click="state.subagent = ''"><Icon name="chevron" class="back" />Back to the chat</button>
      <span class="ellipsis"><strong>{{ subagent?.name ?? 'Subagent' }}</strong> <span class="dim">{{ [subagent?.type, subagent?.working ? 'working' : 'finished'].filter(Boolean).join(', ') }}</span></span>
    </div>
    <template v-if="chatting">
      <Chat />
      <details v-if="!state.subagent && next && settings.tasks" class="todos">
        <summary><Icon name="check" /><span class="dim">{{ done }} of {{ chat.todos.length }} done</span><span class="ellipsis">{{ next.text }}</span></summary>
        <ul><li v-for="(t, i) in chat.todos" :key="i" :class="t.state">{{ t.text }}</li></ul>
      </details>
    </template>

    <div v-if="starting" class="start" role="log" aria-label="Messages"><div class="said">{{ starting.req.prompt }}</div><p class="dim" role="status"><span class="dot working" />{{ starting.req.resume ? 'Opening the conversation' : 'Starting Claude' }}</p></div>

    <div v-if="place === 'dock'" class="ask" :class="{ needs: !screenOpen }">
      <span v-if="!screenOpen && selected"><strong>{{ waitingText(selected) }}.</strong> Answer here with the arrow keys and Enter.</span>
      <span v-else class="dim">Claude Code opened this screen.</span>
      <button v-if="agentPane && screenOpen" class="btn" @click="closeScreen(agentPane)">Close this screen</button>
      <button v-if="canReturn && !agentPane?.peek" class="btn" @click="useScreen(false)">Back to the buttons</button>
      <button class="btn quiet" @click="showTerminal(true)">Full height</button>
    </div>
    <div v-show="pane" class="terms" :class="place">
      <TerminalView v-for="p in state.panes.filter((x) => !x.guide)" :key="p.id" :pane="p" :visible="p.id === pane?.id" :quiet="place === 'hidden'" />
      <div v-if="pane && pane.exit !== undefined && place !== 'hidden'" class="bar">
        <span>{{ pane.agent ? 'This agent\'s terminal was closed.' : pane.exit === 0 ? 'Finished.' : 'Claude Code closed with an error. The reason is above.' }}</span>
        <template v-if="pane.agent"><button class="btn" @click="reattach(pane)">Open again</button></template>
        <template v-else>
          <button v-if="pane.exit !== 0 && pane.req.kind === 'dispatch'" class="btn" title="For example to trust this folder" @click="openClaude(pane.root)">Open Claude Code here</button>
          <button v-if="pane.exit !== 0 && pane.req.kind === 'dispatch'" class="btn primary" @click="retry(pane)">Edit and try again</button>
          <button class="btn" @click="closePane(pane.id)">Close</button>
        </template>
      </div>
    </div>

    <p v-if="chatting && state.subagent" class="dim only">Claude gave this subagent its task and reads its answer. You can write in the chat itself.</p>
    <AskCard v-else-if="chatting && place === 'hidden' && inChat" ref="card" :key="state.selected ?? ''" />
    <Composer v-else-if="chatting && place === 'hidden'" />
    <NewChat v-if="ready" />
    <Home v-else-if="!pane && !selected" />
  </main>
</template>

<style scoped>
.conv { position: relative; display: flex; flex-direction: column; }
.sub { display: flex; align-items: center; gap: 10px; flex: none; padding: 6px 14px 6px 8px; border-bottom: 1px solid var(--line); }
.sub strong { font-weight: 600; color: var(--strong); }
.back { width: 12px; transform: rotate(180deg); }
.only { flex: none; padding: 10px 16px; text-align: center; border-top: 1px solid var(--line); }
.start { flex: 1; display: flex; flex-direction: column; gap: 10px; width: 100%; max-width: 860px; margin: 0 auto; padding: 14px 16px; overflow-y: auto; }
.said { align-self: flex-end; max-width: 88%; padding: 7px 11px; border-radius: 10px; background: var(--selected); color: var(--strong); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.start p { display: flex; align-items: center; gap: 8px; }
.plain { display: flex; align-items: center; min-height: 40px; padding: 0 14px; border-bottom: 1px solid var(--line); }
.plain strong { font-weight: 600; color: var(--strong); }
.terms { position: relative; min-height: 0; }
.terms.full { flex: 1; }
.terms.dock { flex: none; height: 46%; min-height: 200px; }
/* Higher than the window, because Claude Code leaves out answers that don't fit on its screen. */
.terms.hidden { position: absolute; left: 0; right: 0; top: 0; height: max(100%, 1100px); visibility: hidden; pointer-events: none; }
.ask { display: flex; align-items: center; gap: 8px; flex: none; padding: 7px 8px 7px 14px; border-top: 1px solid var(--line); }
.ask > span { flex: 1; min-width: 0; }
.ask.needs { background: var(--needs-soft); border-color: transparent; }
.ask strong { font-weight: 600; color: var(--needs); }
.bar { position: absolute; left: 10px; right: 10px; bottom: 10px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 8px 8px 14px; border-radius: 8px; background: var(--raised); border: 1px solid var(--line); }
.bar span { flex: 1; min-width: 140px; }
.todos { flex: none; width: calc(100% - 16px); max-width: 844px; margin: 0 auto 6px; font-size: 12px; }
.todos summary { display: flex; align-items: center; gap: 7px; padding: 3px 8px; list-style: none; border-radius: 7px; white-space: nowrap; }
.todos summary:hover { background: var(--hover); }
.todos svg { width: 13px; color: var(--green); flex: none; }
.todos ul { max-height: 160px; overflow-y: auto; padding: 4px 8px 4px 28px; color: var(--dim); }
.todos .completed { text-decoration: line-through; }
.todos .in_progress { color: var(--strong); }
</style>
