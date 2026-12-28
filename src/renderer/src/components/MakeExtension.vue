<script setup lang="ts">
import { ref, watch } from 'vue'
import type { StarterKind } from '../../../shared/extensions'

defineProps<{ busy: boolean }>()
const emit = defineEmits<{ create: [name: string, kind: StarterKind, wish: string]; typed: [any: boolean] }>()
const name = ref('')
const wish = ref('')
const kind = ref<StarterKind>('panel')
watch([name, wish], () => emit('typed', !!(name.value || wish.value)))
const KINDS: { key: StarterKind; name: string; about: string }[] = [
  { key: 'panel', name: 'A panel', about: 'A small page next to your files' },
  { key: 'commands', name: 'Commands', about: 'Prompts you use often, one click away' },
  { key: 'theme', name: 'A theme', about: 'Your own colors' }
]
</script>

<template>
  <form @submit.prevent="emit('create', name, kind, wish.trim())">
    <label>Name<input v-model="name" type="text" maxlength="60" required placeholder="Release notes" /></label>
    <fieldset><legend>Start with</legend>
      <label v-for="k in KINDS" :key="k.key" class="kind" :class="{ on: kind === k.key }"><input v-model="kind" type="radio" name="kind" :value="k.key" class="sr" /><strong>{{ k.name }}</strong><span class="dim">{{ k.about }}</span></label>
    </fieldset>
    <label>What should it do? <span class="opt">Optional. Claude builds it for you.</span><textarea v-model="wish" placeholder="Show the TODO comments of the project, grouped by file. Clicking one opens it." /></label>
    <div class="end"><button type="button" class="btn" :disabled="!name.trim() || busy" @click="emit('create', name, kind, '')">Create and edit it myself</button><button class="btn primary" :disabled="!name.trim() || !wish.trim() || busy">Create and let Claude build it</button></div>
  </form>
</template>

<style scoped>
form { display: grid; gap: 14px; padding-top: 4px; }
form > label { display: grid; gap: 5px; color: var(--dim); }
input, textarea { color: var(--text); }
textarea { min-height: 76px; }
strong { font-weight: 600; color: var(--strong); }
.opt { color: var(--faint); }
fieldset { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 0; padding: 0; border: 0; }
legend { padding: 0 0 5px; color: var(--dim); }
.kind { position: relative; display: grid; padding: 8px 10px; border: 1px solid var(--line); border-radius: 9px; }
.kind .dim { font-size: 12px; }
.kind:hover { background: var(--hover); }
.kind.on { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
.kind:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.end { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
</style>
