<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { again, askClaude, stop } from '../run'
import { tip } from '../keys'
import { closeShell, newShell, state, type Pane } from '../store'
import { linkMenu } from '../paths'
import { settings } from '../settings'
import { here } from '../web'
import Icon from './Icon.vue'
import TerminalView from './TerminalView.vue'

const shown = computed(() => state.shells.find((p) => p.id === state.activeShell && p.task))
const failed = (p: Pane): boolean => !!p.exit && !p.stopping
const how = (p: Pane): string => (p.exit === undefined ? (p.stopping ? 'Stopping…' : '') : p.stopping ? 'Stopped' : p.exit ? `Failed with code ${p.exit}` : 'Done')
const bar = ref<HTMLElement>()
// In a narrow window, the open terminal could be out of sight. What stands next to the tabs takes their room.
watch(() => [state.activeShell, shown.value && how(shown.value), shown.value?.url], () => void nextTick(() => bar.value?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })), { immediate: true })
const link = (url: string): void => void window.api.openLink(url)
</script>

<template>
  <section class="island shells" aria-label="Terminal">
    <header>
      <div ref="bar" class="tabs">
        <div v-for="p in state.shells" :key="p.id" class="tab" :class="{ on: p.id === state.activeShell }">
          <template v-if="p.task"><span v-if="p.exit === undefined" class="dot working" /><Icon v-else :name="failed(p) ? 'warn' : p.stopping ? 'stop' : 'check'" :class="failed(p) ? 'bad' : 'good'" /></template>
          <button class="ellipsis" :title="p.task ? `${p.task.command}\n${p.root}` : p.root" @click="state.activeShell = p.id">{{ p.title }}</button>
          <button class="icon-btn x" aria-label="Close terminal" @click="closeShell(p.id)"><Icon name="close" /></button>
        </div>
        <button class="icon-btn" :title="tip('New terminal', 'new-terminal')" aria-label="New terminal" @click="newShell"><Icon name="plus" /></button>
      </div>
      <div v-if="shown" class="does">
        <span role="status" :class="failed(shown) ? 'bad' : 'dim'">{{ how(shown) }}</span>
        <button v-if="shown.url && shown.exit === undefined && settings.browser !== 'claudus'" class="btn" title="Open it in a tab next to the chat" @click="here(shown.url)"><Icon name="globe" />Open here</button>
        <button v-if="shown.url && shown.exit === undefined" class="btn" :title="`Open it ${settings.browser === 'claudus' ? 'in a tab next to the chat' : 'in your browser'}\nRight-click for more`" @click="link(shown.url)" @contextmenu="linkMenu($event, shown.url)"><Icon :name="settings.browser === 'claudus' ? 'globe' : 'out'" />{{ shown.url.replace(/^https?:\/\/|\/$/g, '') }}</button>
        <button class="btn" :class="{ primary: failed(shown) }" title="Adds what it printed, or what you selected, to your message" @click="askClaude(shown)"><Icon name="spark" />{{ failed(shown) ? 'Ask Claude to fix it' : 'Ask Claude' }}</button>
        <button v-if="shown.exit === undefined" class="btn" @click="stop(shown)"><Icon name="stop" />{{ shown.stopping ? 'End now' : 'Stop' }}</button>
        <button v-else class="btn" @click="again(shown)"><Icon name="refresh" />Again</button>
      </div>
    </header>
    <div class="body">
      <TerminalView v-for="p in state.shells" :key="p.id" :pane="p" :visible="state.showTerminal && p.id === state.activeShell" @exited="p.task || closeShell(p.id)" />
    </div>
  </section>
</template>

<style scoped>
.shells { display: flex; flex-direction: column; }
header { display: flex; align-items: center; gap: 10px; padding: 4px 6px; }
.tabs { display: flex; align-items: center; gap: 2px; flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.body { position: relative; flex: 1; min-height: 0; }
.tab { display: flex; align-items: center; gap: 6px; border-radius: 7px; padding-left: 10px; color: var(--dim); max-width: 220px; flex: none; }
.tab.on { background: var(--raised); color: var(--strong); }
.x { width: 24px; }
.does { display: flex; align-items: center; gap: 6px; flex: none; }
.does .btn { height: 26px; padding: 0 10px; }
.bad { color: var(--red); }
.good { color: var(--green); }
</style>
