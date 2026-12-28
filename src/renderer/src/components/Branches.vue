<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { Branch } from '../../../shared/repo'
import { run } from '../git'
import { root, state } from '../store'
import Icon from './Icon.vue'

const emit = defineEmits<{ close: [] }>()
const list = ref<Branch[]>([])
const query = ref('')
const box = ref<HTMLInputElement>()
onMounted(async () => {
  box.value?.focus()
  if (root.value) list.value = await window.api.branches(root.value).catch(() => [])
})
const found = computed(() => list.value.filter((b) => b.name.toLowerCase().includes(query.value.trim().toLowerCase())).slice(0, 60))
/** Spaces are not allowed in a branch name, so "fix the login" becomes "fix-the-login". */
const wanted = computed(() => query.value.trim().replace(/\s+/g, '-'))
const isNew = computed(() => !!wanted.value && !list.value.some((b) => b.name === wanted.value))
function open(b: Branch): void {
  emit('close')
  if (b.name !== state.repo.branch) void run({ do: 'switch', branch: b.name }, `Now on ${b.name}.`)
}
function create(): void {
  emit('close')
  void run({ do: 'create', branch: wanted.value }, `Created ${wanted.value}. You are on it now.`)
}
function enter(): void {
  const exact = list.value.find((b) => b.name === wanted.value)
  if (exact && !exact.elsewhere) open(exact)
  else if (isNew.value) create()
}
</script>

<template>
  <div class="branches">
    <input ref="box" v-model="query" type="text" spellcheck="false" placeholder="Find or name a new branch" aria-label="Find or name a new branch" @keydown.enter.prevent="enter" />
    <button v-if="isNew" class="entry" @click="create"><Icon name="plus" /><strong>Create {{ wanted }}</strong><small>Starts from where you are now. Uncommitted changes come along.</small></button>
    <div class="list">
      <button v-for="b in found" :key="b.name" class="entry" :disabled="b.elsewhere && b.name !== state.repo.branch" :title="b.name" @click="open(b)">
        <Icon v-if="b.name === state.repo.branch" name="check" /><Icon v-else name="branch" /><strong class="ellipsis">{{ b.name }}</strong>
        <small v-if="b.elsewhere && b.name !== state.repo.branch">Open in another worktree</small><small v-else-if="b.remote">Only on {{ state.repo.remote }}. Opening it downloads it.</small>
      </button>
    </div>
  </div>
</template>

<style scoped>
.branches { width: 280px; }
.branches input { margin-bottom: 5px; }
.list { max-height: 260px; overflow-y: auto; }
</style>
