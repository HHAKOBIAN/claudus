<script setup lang="ts">
import type { Detail, Settings } from '../../../shared/settings'
import { change, settings } from '../settings'

/** What the chat shows. The same switches are in the menu of a chat and in Settings. */
defineProps<{ about?: boolean }>()
const DETAIL: { key: Detail; name: string; about: string }[] = [
  { key: 'final', name: 'Final answer', about: 'Only the answer. One line says what Claude did, and opens it.' },
  { key: 'steps', name: 'Short steps', about: 'The answer and what Claude did on the way, in short groups.' },
  { key: 'all', name: 'Everything', about: 'Every step on its own line.' }
]
type Switch = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]
const SWITCHES: { key: Switch; name: string; about: string }[] = [
  { key: 'reasoning', name: 'Reasoning', about: 'A summary of how Claude thought. Works for chats started after you turn this on.' },
  { key: 'edits', name: 'Edits', about: 'Show the changed lines right in the chat.' },
  { key: 'output', name: 'Command output', about: 'Show what commands printed.' },
  { key: 'tasks', name: 'Task list', about: 'Show how far Claude is with its own list.' },
  { key: 'times', name: 'Times', about: 'Show when each message was sent.' },
  { key: 'follow', name: 'Follow', about: 'Keep the newest message in view while Claude writes.' }
]
</script>

<template>
  <div class="view" :class="{ about }">
    <div class="detail" role="radiogroup" aria-label="How much to show"><button v-for="d in DETAIL" :key="d.key" type="button" role="radio" :aria-checked="settings.detail === d.key" :title="d.about" @click="change({ detail: d.key })">{{ d.name }}</button></div>
    <p class="dim">{{ DETAIL.find((d) => d.key === settings.detail)?.about }}</p>
    <label v-for="s in SWITCHES" :key="s.key" :title="s.about"><span>{{ s.name }}<small v-if="about" class="dim">{{ s.about }}</small></span><input type="checkbox" class="switch" role="switch" :checked="settings[s.key]" @change="change({ [s.key]: ($event.target as HTMLInputElement).checked })" /></label>
  </div>
</template>

<style scoped>
.view { width: 280px; padding: 4px; }
.view.about { width: auto; padding: 0; }
.detail { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; padding: 2px; border-radius: 8px; background: var(--panel); }
.detail button { height: 28px; border-radius: 6px; font-size: 12px; text-align: center; color: var(--dim); }
.detail button:hover { color: var(--strong); }
.detail [aria-checked='true'] { background: var(--control-hover); color: var(--strong); font-weight: 500; }
.view p { padding: 6px 4px 8px; min-height: 48px; font-size: 12px; }
.about p { min-height: 0; padding-left: 0; }
label { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 32px; padding: 0 4px; }
.about label { padding: 7px 0; }
small { display: block; font-size: 12px; }
</style>
