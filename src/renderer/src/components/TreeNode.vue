<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import type { DirEntry } from '../../../shared/types'
import { active, openFile } from '../docs'
import { pathMenu } from '../paths'
import { fail, state } from '../store'
import Icon from './Icon.vue'

const props = defineProps<{ root: string; path: string; depth: number }>()
const entries = ref<DirEntry[]>([])
const open = ref(new Set<string>())

async function load(): Promise<void> {
  const list = await window.api.list(props.root, props.path)
  if (JSON.stringify(list) !== JSON.stringify(entries.value)) entries.value = list
}
let timer: ReturnType<typeof setInterval>
onMounted(() => {
  load().catch(fail)
  timer = setInterval(() => { if (!document.hidden) load().catch(() => {}) }, 4000)
})
onUnmounted(() => clearInterval(timer))

const mark = (e: DirEntry): string | undefined =>
  e.dir
    ? state.git.changes.some((c) => c.path.startsWith(e.path + '/')) ? 'dir' : undefined
    : state.git.changes.find((c) => c.path === e.path)?.status
function click(e: DirEntry): void {
  if (!e.dir) return void openFile(e.path)
  open.value.has(e.path) ? open.value.delete(e.path) : open.value.add(e.path)
}
</script>

<template>
  <ul role="group">
    <li v-for="e in entries" :key="e.path" role="treeitem" :aria-expanded="e.dir ? open.has(e.path) : undefined">
      <button class="node" :class="[{ on: active?.path === e.path && !e.dir }, mark(e) && 'changed', mark(e) === '?' || mark(e) === 'A' ? 'added' : '']" :style="{ paddingLeft: 8 + depth * 14 + 'px' }" @click="click(e)" @contextmenu="pathMenu($event, `./${e.path}`)">
        <Icon v-if="e.dir" name="chevron" class="chev" :class="{ down: open.has(e.path) }" /><span v-else class="gap" />
        <span class="ellipsis">{{ e.name }}</span>
      </button>
      <TreeNode v-if="e.dir && open.has(e.path)" :root="root" :path="e.path" :depth="depth + 1" />
    </li>
  </ul>
</template>

<style scoped>
ul { list-style: none; margin: 0; padding: 0; }
.node { display: flex; align-items: center; gap: 5px; width: 100%; height: 25px; padding-right: 8px; border-radius: 6px; text-align: left; }
.node:hover { background: var(--hover); }
.node.on { background: var(--selected); color: var(--strong); }
.changed { color: var(--blue); }
.added { color: var(--green); }
.chev { width: 13px; color: var(--dim); flex: none; }
.chev.down { transform: rotate(90deg); }
.gap { width: 13px; flex: none; }
</style>
