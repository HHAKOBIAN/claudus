<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { keyOf } from '../../../shared/sessions'
import { active, openFile } from '../docs'
import { running } from '../settings'
import { root, selected, state } from '../store'
import ExtensionPanel from './ExtensionPanel.vue'
import RepoPanel from './RepoPanel.vue'
import TreeNode from './TreeNode.vue'

const panels = computed(() => running.value.flatMap((e) => e.manifest.panels.map((panel, i) => ({ key: `ext:${e.id}:${i}`, ext: e, panel }))))
// A panel that was opened stays alive behind the others, so it keeps its state.
const opened = ref(new Set<string>())
const tab = computed(() => (state.sideTab.startsWith('ext:') && !panels.value.some((p) => p.key === state.sideTab) ? 'files' : state.sideTab))
watch(tab, (t) => { if (t.startsWith('ext:')) opened.value.add(t) }, { immediate: true })

const split = (p: string): [string, string] => {
  const i = p.lastIndexOf('/')
  return [p.slice(i + 1), i < 0 ? '' : p.slice(0, i)]
}
const label = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p
const roots = computed(() => [...new Set([root.value, ...state.worktrees].filter((r): r is string => !!r))])
function pick(e: Event): void {
  const path = (e.target as HTMLSelectElement).value
  if (selected.value) state.rootFor[keyOf(selected.value)] = path
  else state.folder = path
}
const WORD = { M: 'Edited', A: 'New', D: 'Deleted', '?': 'New' }
</script>

<template>
  <aside class="island files" aria-label="Files">
    <header role="tablist">
      <button role="tab" :aria-selected="tab === 'files'" :class="{ on: tab === 'files' }" @click="state.sideTab = 'files'">Files</button>
      <button role="tab" :aria-selected="tab === 'changes'" :class="{ on: tab === 'changes' }" @click="state.sideTab = 'changes'">Changes <span v-if="state.git.changes.length">{{ state.git.changes.length }}</span></button>
      <button v-for="p in panels" :key="p.key" role="tab" :aria-selected="tab === p.key" :class="{ on: tab === p.key }" :title="`From ${p.ext.manifest.name}`" @click="state.sideTab = p.key">{{ p.panel.title }}</button>
    </header>

    <template v-for="p in panels" :key="`${p.key}:${p.ext.rev}`"><div v-if="opened.has(p.key)" v-show="tab === p.key" class="ext"><ExtensionPanel :ext="p.ext" :panel="p.panel" /></div></template>

    <template v-if="!tab.startsWith('ext:')">
      <p v-if="!root" class="note">Files appear here when you pick an agent or a folder.</p>
      <template v-else>
        <div class="where">
          <label v-if="roots.length > 1"><span>Folder</span>
            <select :value="root" :title="`${root}\nEach agent can work in its own copy of the project (a worktree).`" @change="pick"><option v-for="r in roots" :key="r" :value="r">{{ label(r) }}</option></select>
          </label>
          <label v-if="tab === 'changes' && state.git.isRepo"><span>Since</span>
            <select v-model="state.diffMode"><option value="uncommitted">the last commit</option><option value="branch">the main branch</option></select>
          </label>
        </div>
        <div class="scroll">
          <TreeNode v-if="tab === 'files'" :key="root" :root="root" path="" :depth="0" role="tree" />
          <template v-else>
            <p v-if="!state.git.isRepo" class="note">This folder is not a git repository, so there is nothing to compare.</p>
            <p v-else-if="!state.git.changes.length" class="note">No changes since {{ state.git.base === 'last commit' ? 'the last commit' : state.git.base || 'the start' }}.</p>
            <button v-for="ch in state.git.changes" :key="ch.path" class="change" :class="{ on: active?.path === ch.path }" :title="ch.path" @click="openFile(ch.path, true)">
              <span class="ellipsis"><span class="n">{{ split(ch.path)[0] }}</span> <span class="dim">{{ split(ch.path)[1] }}</span></span>
              <span class="counts"><i v-if="ch.status !== 'M'" :class="ch.status === 'D' ? 'r' : 'a'">{{ WORD[ch.status] }}</i><template v-else><i v-if="ch.added" class="a">+{{ ch.added }}</i><i v-if="ch.removed" class="r">−{{ ch.removed }}</i><i v-if="!ch.added && !ch.removed" class="dim">Edited</i></template></span>
            </button>
          </template>
        </div>
        <RepoPanel />
      </template>
    </template>
  </aside>
</template>

<style scoped>
.files { display: flex; flex-direction: column; }
header { display: flex; flex-wrap: wrap; gap: 2px; padding: 6px 6px 4px; flex: none; }
header button { height: 28px; padding: 0 10px; border-radius: 7px; color: var(--dim); white-space: nowrap; }
header button:hover { background: var(--hover); }
header button.on { color: var(--strong); background: var(--raised); }
header span { color: var(--accent); margin-left: 3px; }
.where { display: grid; gap: 5px; padding: 2px 8px 6px; }
.where:empty { display: none; }
.where label { display: grid; grid-template-columns: 44px 1fr; align-items: center; color: var(--dim); font-size: 12px; padding-left: 6px; }
select { height: 26px; padding: 0 6px; font-size: 13px; color: var(--text); }
.scroll { flex: 1; min-height: 60px; overflow-y: auto; padding: 2px 6px 10px; }
.ext { flex: 1; min-height: 0; }
.note { padding: 8px 14px; color: var(--dim); }
.change { display: flex; justify-content: space-between; gap: 8px; width: 100%; height: 27px; align-items: center; padding: 0 8px; border-radius: 6px; }
.change:hover { background: var(--hover); }
.change.on { background: var(--selected); }
.n { color: var(--strong); }
.counts { display: flex; gap: 6px; font-size: 12px; font-variant-numeric: tabular-nums; flex: none; }
i { font-style: normal; }
.a { color: var(--green); } .r { color: var(--red); }
</style>
