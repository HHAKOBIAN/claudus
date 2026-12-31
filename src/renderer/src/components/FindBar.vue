<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { chat, composer } from '../chat'
import { tip } from '../keys'
import { state } from '../store'
import Icon from './Icon.vue'

/** at: which match is on screen, from 0. */
const props = defineProps<{ at: number; count: number }>()
const query = defineModel<string>({ required: true })
const emit = defineEmits<{ go: [by: number]; close: [] }>()

const box = ref<HTMLInputElement>()
const focus = (): void => box.value?.select()
onMounted(focus)
defineExpose({ focus })

function close(): void {
  emit('close')
  composer.focus()
}
function keys(e: KeyboardEvent): void {
  if (e.isComposing) return
  if (e.key === 'Escape') close()
  else if (e.key === 'Enter') emit('go', e.shiftKey ? -1 : 1)
  else if (e.key === 'ArrowUp') emit('go', 1)
  else if (e.key === 'ArrowDown') emit('go', -1)
  else return
  e.preventDefault()
  e.stopPropagation()
}
function everywhere(): void {
  const words = query.value.trim()
  emit('close')
  Object.assign(state, { searchFor: words, overlay: 'search' })
}
</script>

<template>
  <div class="bar" role="search" aria-label="Find in this chat" @keydown="keys">
    <Icon name="search" />
    <input ref="box" v-model="query" type="text" aria-label="Find in this chat" placeholder="Find in this chat" spellcheck="false" />
    <span v-if="query.trim()" class="n" role="status">{{ props.count ? `${props.at + 1} of ${props.count}` : 'Not found' }}</span>
    <button v-if="query.trim() && (!count || chat.cut)" class="btn all" :title="tip(chat.cut ? 'This chat is long, and only its newer part is here. This searches all of it.' : 'Search what was said in every chat', 'search')" @click="everywhere">All chats</button>
    <button class="icon-btn" :disabled="!count" title="Earlier (Enter)" aria-label="Earlier match" @click="emit('go', 1)"><Icon name="chevron" class="up" /></button>
    <button class="icon-btn" :disabled="!count" title="Later (Shift+Enter)" aria-label="Later match" @click="emit('go', -1)"><Icon name="chevron" class="down" /></button>
    <button class="icon-btn" title="Close (Esc)" aria-label="Close the search" @click="close"><Icon name="close" /></button>
  </div>
</template>

<style scoped>
.bar { position: absolute; top: 8px; right: 14px; z-index: 2; display: flex; align-items: center; gap: 4px; width: min(420px, calc(100% - 28px)); padding: 4px 4px 4px 11px; border: 1px solid var(--line); border-radius: 10px; background: var(--raised); box-shadow: 0 6px 22px #0005; }
.bar > svg { flex: none; color: var(--dim); }
input { flex: 1; min-width: 40px; height: 28px; padding: 0 6px; border: 0; background: none; outline: none; }
.n { flex: none; padding: 0 4px; font-size: 12px; color: var(--dim); font-variant-numeric: tabular-nums; }
.all { flex: none; height: 24px; padding: 0 8px; font-size: 12px; }
.icon-btn { flex: none; }
.up { transform: rotate(-90deg); }
.down { transform: rotate(90deg); }
</style>
