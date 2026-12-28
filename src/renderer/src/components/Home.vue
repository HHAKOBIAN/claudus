<script setup lang="ts">
import { computed } from 'vue'
import { displayName, keyOf, waitingText } from '../../../shared/sessions'
import { account, signIn } from '../account'
import { needsYou, openClaude, pickFolder, select, state } from '../store'
import Icon from './Icon.vue'

const mac = window.api.platform === 'darwin'
const folder = computed(() => state.folder?.split(/[\\/]/).filter(Boolean).pop())
const first = computed(() => state.loaded && !state.sessions.length)
const needs = computed(() => (needsYou.value.length === 1 ? 'One agent needs you' : `${needsYou.value.length} agents need you`))
const install = (): void => void window.api.openLink('https://code.claude.com/docs')
</script>

<template>
  <div class="home"><div class="box">
    <template v-if="state.error">
      <h2>Claude Code did not answer</h2>
      <p class="dim">{{ state.error }}</p>
      <div class="actions"><button class="btn primary" @click="install">How to install Claude Code</button></div>
    </template>
    <template v-else-if="account && !account.signedIn">
      <h2>Sign in to start</h2>
      <p class="dim">Flottille runs the Claude Code on this computer. You sign in with Claude Code itself, in your browser.</p>
      <div class="actions"><button class="btn primary" @click="signIn()">Sign in with Claude</button><button class="btn" @click="signIn(true)">Use an API account</button></div>
    </template>
    <template v-else>
      <h2>{{ folder ?? (needsYou.length ? needs : first ? 'Welcome to Flottille' : 'Pick an agent on the left') }}</h2>
      <p v-if="folder" class="dim">Start an agent that works here in the background, or talk to Claude Code directly.</p>
      <ol v-else-if="first">
        <li><strong>Open a folder</strong><span class="dim">The project Claude should work on.</span></li>
        <li><strong>Start an agent</strong><span class="dim">Describe a task. It works in the background while you do something else.</span></li>
        <li><strong>Answer and review</strong><span class="dim">An agent with a question moves to “Needs you”. What it edited is under Changes.</span></li>
      </ol>
      <p v-else-if="!needsYou.length" class="dim">You see its conversation here and its files on the right.</p>
      <div class="actions">
        <button class="btn primary" @click="state.overlay = 'new'"><Icon name="plus" />New agent <kbd>{{ mac ? '⌘N' : 'Ctrl+Shift+N' }}</kbd></button>
        <button v-if="state.folder" class="btn" @click="openClaude(state.folder)">Open Claude Code</button>
        <button v-else class="btn" @click="pickFolder">Open folder</button>
        <button class="btn quiet" @click="state.overlay = 'help'">How it works</button>
      </div>
      <section v-if="needsYou.length" :class="{ first: !folder }">
        <h3 v-if="folder">{{ needs }}</h3>
        <ul class="waiting"><li v-for="s in needsYou" :key="keyOf(s)"><button @click="select(keyOf(s))"><span class="dot needs" /><strong class="ellipsis">{{ displayName(s) }}</strong><span class="dim">{{ waitingText(s) }}</span></button></li></ul>
      </section>
    </template>
  </div></div>
</template>

<style scoped>
.home { flex: 1; min-height: 0; overflow-y: auto; display: grid; place-items: center; padding: 24px; }
.box { display: grid; gap: 10px; width: min(460px, 100%); }
h2 { font-size: 18px; font-weight: 600; color: var(--strong); }
strong { font-weight: 600; color: var(--strong); }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
section { margin-top: 14px; }
/* Nothing is chosen, so the agents that wait come before the buttons. */
section.first { order: 1; margin: 0; }
.box:has(.first) .actions { order: 2; }
h3 { margin-bottom: 6px; color: var(--dim); }
.primary kbd { color: inherit; background: #0000001f; }
ol { counter-reset: n; display: grid; gap: 10px; }
ol li { counter-increment: n; display: grid; grid-template-columns: 26px 1fr; }
ol li::before { content: counter(n); grid-row: 1 / 3; color: var(--dim); font-variant-numeric: tabular-nums; }
.waiting button { display: flex; align-items: center; gap: 9px; width: 100%; padding: 7px 9px; border-radius: 8px; background: var(--needs-soft); }
.waiting button:hover { background: var(--hover); }
.waiting li + li { margin-top: 4px; }
.waiting strong { flex: 1; }
</style>
