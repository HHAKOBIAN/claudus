<script setup lang="ts">
import { computed } from 'vue'
import { displayName, keyOf, needText } from '../../../shared/sessions'
import { account, signIn } from '../account'
import { inBrowser } from '../settings'
import { needsYou, select, state } from '../store'
import { openProject } from '../windows'
import logo from '../../../../build/icon.svg'
import Icon from './Icon.vue'

const first = computed(() => state.loaded && !state.sessions.length)
const needs = computed(() => (needsYou.value.length === 1 ? 'One agent needs you' : `${needsYou.value.length} agents need you`))
const install = (): void => inBrowser('https://code.claude.com/docs')
</script>

<template>
  <div class="home"><div class="box">
    <template v-if="state.error">
      <h2>Claude Code did not answer</h2>
      <p class="dim">{{ state.error }}</p>
      <div class="actions"><button class="btn primary" @click="install">How to install Claude Code</button></div>
    </template>
    <template v-else-if="account && !account.signedIn">
      <img class="logo" :src="logo" alt="" />
      <h2>Sign in to start</h2>
      <p class="dim">Claudus runs the Claude Code on this computer. You sign in with Claude Code itself, in your browser.</p>
      <div class="actions"><button class="btn primary" @click="signIn()">Sign in with Claude</button><button class="btn" @click="signIn(true)">Use an API account</button></div>
    </template>
    <template v-else>
      <img v-if="first" class="logo" :src="logo" alt="" />
      <h2>{{ needsYou.length ? needs : first ? 'Welcome to Claudus' : 'Pick a chat on the left' }}</h2>
      <ol v-if="first">
        <li><strong>Open a folder</strong><span class="dim">The project Claude should work on.</span></li>
        <li><strong>Write to Claude</strong><span class="dim">It works in the background, so you can start another chat or do something else.</span></li>
        <li><strong>Follow and check</strong><span class="dim">The chat shows each step, and Changes what Claude edited. If it asks something, the chat moves to “Needs you”.</span></li>
      </ol>
      <p v-else-if="!needsYou.length" class="dim">You see its conversation here and its files on the right.</p>
      <div class="actions">
        <button class="btn primary" @click="openProject"><Icon name="files" />Open folder</button>
        <button class="btn quiet" @click="state.overlay = 'help'">How it works</button>
        <button v-if="!first" class="btn quiet" @click="state.overlay = 'extensions'">Tools and skills</button>
      </div>
      <button v-if="first" class="more" @click="state.overlay = 'extensions'"><Icon name="puzzle" /><span><strong>Give Claude more to work with</strong><span class="dim">A browser to try out your site, current documentation, and skills that were read before they got in the list.</span></span><Icon name="chevron" /></button>
      <section v-if="needsYou.length">
        <ul class="waiting"><li v-for="s in needsYou" :key="keyOf(s)"><button @click="select(keyOf(s))"><span class="dot needs" /><strong class="ellipsis">{{ displayName(s) }}</strong><span class="dim">{{ needText(s) }}</span></button></li></ul>
      </section>
    </template>
  </div></div>
</template>

<style scoped>
.home { flex: 1; min-height: 0; overflow-y: auto; display: grid; place-items: center; padding: 24px; }
.box { display: grid; gap: 10px; width: min(460px, 100%); }
.logo { width: 56px; height: 56px; margin-bottom: 4px; }
h2 { font-size: 18px; font-weight: 600; color: var(--strong); }
strong { font-weight: 600; color: var(--strong); }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
/* The agents that wait come before the buttons. */
section { order: 1; }
.box:has(section) .actions { order: 2; }
ol { counter-reset: n; display: grid; gap: 10px; }
ol li { counter-increment: n; display: grid; grid-template-columns: 26px 1fr; }
ol li::before { content: counter(n); grid-row: 1 / 3; color: var(--dim); font-variant-numeric: tabular-nums; }
.more { display: flex; align-items: center; gap: 12px; margin-top: 14px; padding: 11px 14px; border: 1px solid var(--line); border-radius: 10px; }
.more:hover { background: var(--hover); }
.more > span { flex: 1; display: grid; }
.more svg { flex: none; color: var(--dim); }
.waiting button { display: flex; align-items: center; gap: 9px; width: 100%; padding: 7px 9px; border-radius: 8px; background: var(--needs-soft); }
.waiting button:hover { background: var(--hover); }
.waiting li + li { margin-top: 4px; }
.waiting strong { flex: 1; }
</style>
