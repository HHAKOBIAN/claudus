<script setup lang="ts">
import { computed, watch } from 'vue'
import { bucketOf, canAttach, waitingText } from '../../../shared/sessions'
import { chat, chatting, closeScreen, composer, pane as agentPane, showTerminal } from '../chat'
import { activePane, attach, closePane, focusPane, openClaude, reattach, retry, selected, state } from '../store'
import Chat from './Chat.vue'
import Composer from './Composer.vue'
import ConvHeader from './ConvHeader.vue'
import Home from './Home.vue'
import Icon from './Icon.vue'
import TerminalView from './TerminalView.vue'

const pane = computed(() => activePane.value)
const asks = computed(() => !!selected.value && canAttach(selected.value) && bucketOf(selected.value) === 'needs')
/**
 * full: Claude Code's own screen. dock: that screen under the chat, for a question or a screen like /context.
 * hidden: it still runs behind the chat and passes messages on.
 */
const place = computed(() => {
  if (!chatting.value) return 'full'
  return asks.value || agentPane.value?.peek ? 'dock' : 'hidden'
})
// An agent that starts to wait needs its live screen, even if it was only being read.
watch(asks, (now) => { if (now && selected.value) attach(selected.value) }, { immediate: true })
watch(place, (now) => {
  if (now === 'hidden') composer.focus()
  else if (pane.value) focusPane(pane.value.id)
})
const next = computed(() => chat.todos.find((t) => t.state === 'in_progress') ?? chat.todos.find((t) => t.state === 'pending'))
const done = computed(() => chat.todos.filter((t) => t.state === 'completed').length)
/** A screen such as /usage, which only has to be closed. */
const screenOpen = computed(() => !asks.value || selected.value?.waitingFor === 'dialog open')
const name = computed(() => (pane.value && !pane.value.agent ? pane.value.title : ''))
</script>

<template>
  <main class="island conv" aria-label="Conversation">
    <ConvHeader v-if="selected && !state.activeExtra" :s="selected" />
    <header v-else-if="name" class="plain"><strong class="ellipsis">{{ name }}</strong></header>

    <template v-if="chatting">
      <Chat />
      <details v-if="next" class="todos">
        <summary><Icon name="check" /><span class="dim">{{ done }} of {{ chat.todos.length }} done</span><span class="ellipsis">{{ next.text }}</span></summary>
        <ul><li v-for="(t, i) in chat.todos" :key="i" :class="t.state">{{ t.text }}</li></ul>
      </details>
    </template>

    <div v-if="place === 'dock'" class="ask" :class="{ needs: !screenOpen }">
      <span v-if="!screenOpen && selected"><strong>{{ waitingText(selected) }}.</strong> Answer here with the arrow keys and Enter.</span>
      <span v-else class="dim">Claude Code opened this screen.</span>
      <button v-if="agentPane && screenOpen" class="btn" @click="closeScreen(agentPane)">Close this screen</button>
      <button class="btn quiet" @click="showTerminal(true)">Full height</button>
    </div>
    <div v-show="pane" class="terms" :class="place">
      <TerminalView v-for="p in state.panes" :key="p.id" :pane="p" :visible="p.id === pane?.id" :quiet="place === 'hidden'" />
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

    <Composer v-if="chatting && place === 'hidden'" />
    <Home v-if="!pane && !selected" />
  </main>
</template>

<style scoped>
.conv { position: relative; display: flex; flex-direction: column; }
.plain { display: flex; align-items: center; min-height: 40px; padding: 0 14px; border-bottom: 1px solid var(--line); }
.plain strong { font-weight: 600; color: var(--strong); }
.terms { position: relative; min-height: 0; }
.terms.full { flex: 1; }
.terms.dock { flex: none; height: 46%; min-height: 200px; }
/* The same size as when docked, so nothing is redrawn when a question comes. */
.terms.hidden { position: absolute; left: 0; right: 0; bottom: 0; height: 46%; min-height: 200px; visibility: hidden; pointer-events: none; }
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
