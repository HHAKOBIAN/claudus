<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { gap, hidden } from '../../../shared/snippets'
import { asking, copy, loadServers, run, servers } from '../snippets'
import { folderName, root } from '../store'

/** Opens next to a command in an answer: copy it, or run it here or on a server. */
const panel = ref<HTMLElement>()
const text = ref('')
/** Empty for this computer. It is asked each time, so nothing lands on a server by habit. */
const server = ref('')
const s = computed(() => asking.value?.snippet)
const odd = computed(() => hidden(text.value))
const blank = computed(() => gap(text.value))
const rows = computed(() => Math.min(8, text.value.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 52)), 0)))
watch(asking, async (now) => {
  if (!now) return panel.value?.hidePopover()
  text.value = now.snippet.text
  server.value = ''
  void loadServers()
  await nextTick()
  panel.value?.showPopover()
})
async function toggled(e: Event): Promise<void> {
  removeEventListener('blur', close)
  if ((e as ToggleEvent).newState !== 'open') return void (asking.value = null)
  addEventListener('blur', close)
  await nextTick()
  const { at } = asking.value!
  const p = panel.value!
  const top = at.bottom + 6 + p.offsetHeight < innerHeight - 8 ? at.bottom + 6 : Math.max(8, at.top - p.offsetHeight - 6)
  Object.assign(p.style, { left: `${Math.max(8, Math.min(at.left, innerWidth - p.offsetWidth - 8))}px`, top: `${top}px` })
  p.querySelector<HTMLElement>('.btn.primary')?.focus()
}
const close = (): void => { asking.value = null }
function go(): void {
  if (!s.value || odd.value || !text.value.trim()) return
  run({ ...s.value, text: text.value }, server.value)
  close()
}
</script>

<template>
  <div ref="panel" popover class="menu run-panel" role="group" aria-label="Run this" @toggle="toggled">
    <template v-if="s">
      <p v-if="s.kind === 'script'"><strong>{{ s.file }}</strong> <span class="dim">{{ s.text.split('\n').length }} lines</span></p>
      <textarea v-else v-model="text" :rows="rows" class="mono" spellcheck="false" aria-label="Command" @keydown.enter.exact.prevent="go" />
      <p v-if="odd" class="careful">It has characters that you cannot see, so it may do something else than it shows. Claudus does not run it.</p>
      <p v-else-if="blank" class="careful">Fill in <span class="mono">{{ blank }}</span> first{{ s.kind === 'script' ? '. Download the script for that' : '' }}.</p>
      <label v-if="servers.length">Where<select v-model="server"><option value="">This computer</option><optgroup label="On a server"><option v-for="x in servers" :key="x" :value="x">{{ x }}</option></optgroup></select></label>
      <p class="dim where">{{ server ? `It starts in your home folder on ${server}.` : `It starts in the folder ${folderName(root ?? '')}.` }}</p>
      <div class="do"><button v-if="asking?.full" class="btn" @click="copy(text), close()">Copy</button><button class="btn primary" :disabled="odd || !text.trim()" @click="go">{{ server ? `Run on ${server}` : 'Run' }}</button></div>
    </template>
  </div>
</template>

<style scoped>
.menu.run-panel { width: 400px; max-width: calc(100vw - 16px); padding: 10px; }
.menu.run-panel:popover-open { display: grid; gap: 8px; }
.menu.run-panel p { padding: 0; overflow-wrap: anywhere; }
strong { font-weight: 600; color: var(--strong); }
textarea { width: 100%; min-height: 0; padding: 7px 9px; border: 1px solid var(--line); border-radius: 7px; background: var(--window); font-size: 12px; line-height: 1.5; resize: none; }
label { display: flex; align-items: center; gap: 10px; }
select { flex: 1; min-width: 0; height: 30px; padding: 0 9px; }
.where { font-size: 12px; }
.careful { color: var(--needs); }
.do { display: flex; justify-content: flex-end; gap: 8px; }
.do .primary { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
</style>
