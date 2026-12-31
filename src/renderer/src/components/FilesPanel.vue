<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { keyOf } from '../../../shared/sessions'
import { act } from '../actions'
import { pathMenu } from '../paths'
import { running } from '../settings'
import { began, openExtension, root, selected, state } from '../store'
import { tip } from '../keys'
import { FILE_MANAGER } from '../words'
import Changes from './Changes.vue'
import ExtensionPanel from './ExtensionPanel.vue'
import Icon from './Icon.vue'
import RepoPanel from './RepoPanel.vue'
import TreeNode from './TreeNode.vue'

const panels = computed(() => running.value.flatMap((e) => e.manifest.panels.map((panel, i) => ({ key: `ext:${e.id}:${i}`, id: `ext:${e.id}:panel:${i}`, ext: e, panel }))))
// A panel that was opened stays alive behind the others, so it keeps its state.
const opened = ref(new Set<string>())
const tab = computed(() => (state.sideTab.startsWith('ext:') && !panels.value.some((p) => p.key === state.sideTab) ? 'files' : state.sideTab))
watch(tab, (t) => { if (t.startsWith('ext:')) opened.value.add(t) }, { immediate: true })

const shown = computed(() => panels.value.find((p) => p.key === tab.value))

const label = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p
const roots = computed(() => [...new Set([root.value, ...state.worktrees].filter((r): r is string => !!r))])
function pick(e: Event): void {
  const path = (e.target as HTMLSelectElement).value
  if (selected.value) state.rootFor[keyOf(selected.value)] = path
  else state.folder = path
}
</script>

<template>
  <aside class="island files" aria-label="Files">
    <header role="tablist">
      <button role="tab" :aria-selected="tab === 'files'" :class="{ on: tab === 'files' }" @click="state.sideTab = 'files'">Files</button>
      <button role="tab" :aria-selected="tab === 'changes'" :class="{ on: tab === 'changes' }" :title="tip('What Claude changed', 'changes')" @click="state.sideTab = 'changes'">Changes <span v-if="state.git.changes.length">{{ state.git.changes.length }}</span></button>
      <button v-for="p in panels" :key="p.key" role="tab" :aria-selected="tab === p.key" :class="{ on: tab === p.key }" :title="tip(`From ${p.ext.manifest.name}`, p.id)" @click="state.sideTab = p.key">{{ p.panel.title }}</button>
      <button v-if="shown" class="icon-btn folder" :aria-pressed="state.large" :title="tip(state.large ? 'Small again' : 'Large, over the chat', 'large')" :aria-label="state.large ? 'Make the panel small again' : 'Make the panel large'" @click="act('large')"><Icon :name="state.large ? 'shrink' : 'grow'" /></button>
      <button v-if="shown" class="icon-btn" :title="`Manage ${shown.ext.manifest.name}: its settings, shortcuts, and off`" :aria-label="`Manage ${shown.ext.manifest.name}`" @click="openExtension(shown.ext.id)"><Icon name="settings" /></button>
      <button v-else-if="root" class="icon-btn folder" :title="`${root}\nCopy its path, or open it in ${FILE_MANAGER}`" aria-label="This folder" @click="pathMenu($event, root)" @contextmenu="pathMenu($event, root)"><Icon name="more" /></button>
    </header>

    <template v-for="p in panels" :key="`${p.key}:${p.ext.rev}`"><div v-if="opened.has(p.key)" v-show="tab === p.key" class="ext"><ExtensionPanel :ext="p.ext" :panel="p.panel" :shown="tab === p.key" /></div></template>

    <template v-if="!tab.startsWith('ext:')">
      <p v-if="!root" class="note">Files appear here when you pick an agent or a folder.</p>
      <template v-else>
        <div class="where">
          <label v-if="roots.length > 1"><span>Folder</span>
            <select :value="root" :title="`${root}\nEach agent can work in its own copy of the project (a worktree).`" @change="pick"><option v-for="r in roots" :key="r" :value="r">{{ label(r) }}</option></select>
          </label>
          <label v-if="tab === 'changes' && state.git.isRepo"><span>Since</span>
            <select v-model="state.diffMode"><option value="uncommitted">the last commit</option><option v-if="began" value="chat">this chat began</option><option value="branch">the main branch</option></select>
          </label>
        </div>
        <div v-if="tab === 'files'" class="scroll"><TreeNode :key="root" :root="root" path="" :depth="0" role="tree" /></div>
        <Changes v-else :key="`changes ${root}`" />
        <RepoPanel />
      </template>
    </template>
  </aside>
</template>

<style scoped>
/* It only scrolls as a whole when the window is too low for everything in it. */
.files { display: flex; flex-direction: column; overflow: hidden auto; }
/* A second line would come and go with the number of changes, and move the panel under the mouse. With many panels, the names get shorter. */
header { display: flex; gap: 2px; padding: 6px 6px 4px; flex: none; overflow: hidden; }
header button { flex: 0 1 auto; min-width: 30px; height: 28px; padding: 0 9px; border-radius: 7px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
header button:hover { background: var(--hover); }
header button.on { color: var(--strong); background: var(--raised); }
header .icon-btn { flex: none; width: 26px; min-width: 0; padding: 0; }
header .folder { margin-left: auto; }
header span { color: var(--accent); margin-left: 3px; }
.where { display: grid; gap: 5px; padding: 2px 8px 6px; }
.where:empty { display: none; }
.where label { display: grid; grid-template-columns: 44px 1fr; align-items: center; color: var(--dim); font-size: 12px; padding-left: 6px; }
select { height: 26px; padding: 0 6px; font-size: 13px; color: var(--text); }
.scroll { flex: 1; min-height: 60px; overflow-y: auto; padding: 2px 6px 10px; }
.ext { flex: 1; min-height: 0; }
.note { padding: 8px 14px; color: var(--dim); }
</style>
