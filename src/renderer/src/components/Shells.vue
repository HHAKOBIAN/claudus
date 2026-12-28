<script setup lang="ts">
import { closeShell, newShell, state } from '../store'
import Icon from './Icon.vue'
import TerminalView from './TerminalView.vue'
</script>

<template>
  <section class="island shells" aria-label="Terminal">
    <header>
      <div v-for="p in state.shells" :key="p.id" class="tab" :class="{ on: p.id === state.activeShell }">
        <button class="ellipsis" :title="p.root" @click="state.activeShell = p.id">{{ p.title }}</button>
        <button class="icon-btn x" aria-label="Close terminal" @click="closeShell(p.id)"><Icon name="close" /></button>
      </div>
      <button class="icon-btn" title="New terminal" aria-label="New terminal" @click="newShell"><Icon name="plus" /></button>
    </header>
    <div class="body">
      <TerminalView v-for="p in state.shells" :key="p.id" :pane="p" :visible="state.showTerminal && p.id === state.activeShell" @exited="closeShell(p.id)" />
    </div>
  </section>
</template>

<style scoped>
.shells { display: flex; flex-direction: column; }
header { display: flex; align-items: center; gap: 2px; padding: 4px 6px; }
.body { position: relative; flex: 1; min-height: 0; }
.tab { display: flex; align-items: center; border-radius: 7px; padding-left: 10px; color: var(--dim); max-width: 200px; }
.tab.on { background: var(--raised); color: var(--strong); }
.x { width: 24px; }
</style>
