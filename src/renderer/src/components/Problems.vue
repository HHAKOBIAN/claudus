<script setup lang="ts">
import { computed } from 'vue'
import { askToFix, fixProblems, goTo, here } from '../code'
import { keyText, tip } from '../keys'
import Icon from './Icon.vue'
import Menu from './Menu.vue'

/** What is wrong in the file on screen, and what to do about it. Not there when nothing is. */
const all = computed(() => here.value?.problems ?? [])
const failed = computed(() => here.value?.failed ?? [])
const worst = computed(() => (all.value.some((p) => p.level === 'error') ? 'error' : all.value.some((p) => p.level === 'warning') ? 'warning' : 'info'))
const count = computed(() => (all.value.length === 1 ? '1 problem' : `${all.value.length} problems`))
const MOST = 9
</script>

<template>
  <Menu v-if="all.length || failed.length" :label="all.length ? count : 'Not checked'" :hint="tip(all.length ? `${count} in this file` : failed[0], 'problems')" opens="problems">
    <template #button="{ open }"><span class="count" :class="[all.length ? worst : 'failed', { open }]"><Icon name="warn" />{{ all.length || '' }}</span></template>
    <template #default="{ close }">
      <div class="list">
        <p v-for="f in failed" :key="f" class="bad">{{ f }}</p>
        <button v-for="(p, i) in all.slice(0, MOST)" :key="i" class="entry" @click="close(), goTo(p)">
          <span class="spot" :class="p.level" /><strong>{{ p.message }}</strong><small>Line {{ p.line }}<template v-if="p.rule || p.by"> · {{ [p.by, p.rule].filter(Boolean).join(', ') }}</template></small>
        </button>
        <p v-if="all.length > MOST" class="dim">And {{ all.length - MOST }} more<template v-if="keyText('next-problem')">. {{ keyText('next-problem') }} goes through them</template>.</p>
        <template v-if="all.length">
          <hr />
          <button v-if="here?.fixable" class="entry" @click="close(), fixProblems()"><Icon name="check" /><strong>Fix what can be fixed</strong><kbd v-if="keyText('fix-problems')">{{ keyText('fix-problems') }}</kbd></button>
          <button class="entry" @click="close(), askToFix()"><Icon name="spark" /><strong>Ask Claude to fix them</strong><kbd v-if="keyText('ask-fix')">{{ keyText('ask-fix') }}</kbd><small>Writes the message, for you to send</small></button>
        </template>
      </div>
    </template>
  </Menu>
</template>

<style scoped>
.count { display: flex; align-items: center; gap: 4px; height: 26px; padding: 0 8px; border-radius: 7px; font-size: 12px; font-variant-numeric: tabular-nums; color: var(--dim); }
.count:hover, .count.open { background: var(--hover); }
.error { color: var(--red); }
.warning { color: var(--needs); }
.info { color: var(--blue); }
.list { width: 306px; }
.bad { color: var(--red); overflow-wrap: anywhere; }
.spot { justify-self: center; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.entry strong { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
</style>
