<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { active, activate, closeDoc, editorRef, keepMine, models, reload, save, tabs, toggleDiff, type Doc } from '../docs'
import { editorOptions, monaco, textSize } from '../monaco'
import { settings } from '../settings'
import { askAbout, mention } from '../mention'
import Icon from './Icon.vue'

const plainEl = ref<HTMLElement>()
const diffEl = ref<HTMLElement>()
let plain: monaco.editor.IStandaloneCodeEditor
let diff: monaco.editor.IStandaloneDiffEditor
const views = new Map<string, monaco.editor.ICodeEditorViewState | null>()
let shown: string | undefined
/** These write a message about the selected lines. The person reads and sends it. */
const ASKS = [
  ['explain', 'Ask Claude to Explain This', 'Explain what this does and why it is written this way. Change nothing.'],
  ['fix', 'Ask Claude to Fix This', 'Find what is wrong here and fix it.'],
  ['test', 'Ask Claude to Test This', 'Write tests for this and run them.']
]
const name = (d: Doc): string => d.path.split('/').pop()!

function show(): void {
  if (shown && !diffShown) views.set(shown, plain.saveViewState())
  const doc = active.value
  const m = doc && models.get(doc.key)
  if (!doc || !m) {
    plain.setModel(null)
    diff.setModel(null)
    editorRef.value = null
    shown = undefined
    return
  }
  const readOnly = doc.gone
  if (doc.diff) {
    plain.setModel(null)
    diff.setModel({ original: m.original, modified: m.model })
    diff.updateOptions({ readOnly })
    editorRef.value = diff.getModifiedEditor()
  } else {
    diff.setModel(null)
    plain.setModel(m.model)
    plain.updateOptions({ readOnly })
    const v = views.get(doc.key)
    if (v) plain.restoreViewState(v)
    editorRef.value = plain
  }
  shown = doc.key
  diffShown = doc.diff
}
let diffShown = false
// Created after an await, so Vue doesn't stop it with the component.
let stopWatching: (() => void) | undefined

onMounted(async () => {
  await document.fonts.load('13px "JetBrains Mono"')
  if (!plainEl.value || !diffEl.value) return
  plain = monaco.editor.create(plainEl.value, { ...editorOptions, ...textSize(), model: null })
  diff = monaco.editor.createDiffEditor(diffEl.value, {
    ...editorOptions, ...textSize(), renderSideBySide: false, hideUnchangedRegions: { enabled: true }, renderOverviewRuler: false
  })
  for (const e of [plain, diff.getModifiedEditor()]) {
    e.addAction({
      id: 'claudus.save', label: 'Save', keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS],
      run: () => { if (active.value) void save(active.value) }
    })
    e.addAction({
      id: 'claudus.mention', label: 'Add to the Message', contextMenuGroupId: 'navigation', contextMenuOrder: 0,
      run: () => void mention()
    })
    for (const [i, [id, label, text]] of ASKS.entries()) e.addAction({ id: `claudus.${id}`, label, contextMenuGroupId: 'navigation', contextMenuOrder: i + 1, run: () => askAbout(text) })
  }
  const stops = [
    watch([() => active.value?.key, () => active.value?.diff], show, { immediate: true, flush: 'post' }),
    watch(() => settings.codeSize, () => { plain.updateOptions(textSize()); diff.updateOptions(textSize()) })
  ]
  stopWatching = () => stops.forEach((stop) => stop())
})
onBeforeUnmount(() => { stopWatching?.(); editorRef.value = null; plain?.dispose(); diff?.dispose() })
</script>

<template>
  <section class="island editor" aria-label="Editor">
    <header>
      <div class="tabs">
        <div v-for="d in tabs" :key="d.key" class="tab" :class="{ on: d === active }" @mousedown.middle.prevent="closeDoc(d)">
          <button :title="d.path" @click="activate(d)">{{ name(d) }}</button>
          <button class="icon-btn x" :class="{ dirty: d.dirty }" :aria-label="`Close ${name(d)}`" @click="closeDoc(d)"><Icon name="close" /></button>
        </div>
      </div>
    </header>
    <div v-if="active" class="tools">
      <span class="ellipsis dim path" :title="active.path">{{ active.path }}</span>
      <button v-if="active.dirty" class="btn primary" @click="save(active)">Save</button>
      <button class="btn quiet" :class="{ on: active.diff }" :disabled="active.gone" :title="active.gone ? 'This file was deleted' : 'Compare with the last commit'" :aria-pressed="active.diff" @click="toggleDiff(active)"><Icon name="diff" />Show changes</button>
      <button class="btn quiet" title="Add this file, or the lines you selected, to your message" @click="mention"><Icon name="mention" />Add to message</button>
    </div>
    <div v-if="active?.conflict" class="conflict" role="alert">
      <span>This file changed on disk while you were editing it.</span>
      <button class="btn" @click="reload(active)">Use the disk version</button>
      <button class="btn" @click="keepMine(active)">Keep mine</button>
    </div>
    <div class="host">
      <div v-show="active && !active.diff" ref="plainEl" class="fill" />
      <div v-show="active?.diff" ref="diffEl" class="fill" />
    </div>
  </section>
</template>

<style scoped>
.editor { display: flex; flex-direction: column; }
header { display: flex; align-items: center; gap: 2px; padding: 6px 6px 4px; }
.tabs { display: flex; gap: 2px; flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.tab { display: flex; align-items: center; height: 28px; border-radius: 7px; padding-left: 10px; color: var(--dim); white-space: nowrap; flex: none; }
.tab:hover { background: var(--hover); }
.tab.on { background: var(--raised); color: var(--strong); }
.x { width: 24px; height: 24px; opacity: 0; }
.tab:hover .x, .tab.on .x, .x:focus-visible { opacity: 1; }
.x.dirty { opacity: 1; color: var(--needs); }
.tools { display: flex; align-items: center; gap: 2px; padding: 0 6px 4px 14px; flex: none; container-type: inline-size; }
.path { flex: 1; font-size: 12px; direction: rtl; text-align: left; unicode-bidi: plaintext; }
.tools .btn { height: 26px; font-size: 12px; }
@container (max-width: 380px) { .path { visibility: hidden; } }
.conflict { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 2px 8px 6px; padding: 8px 8px 8px 12px; border-radius: 8px; background: var(--needs-soft); color: var(--strong); }
.conflict span { flex: 1 1 180px; }
.host { position: relative; flex: 1; min-height: 0; }
.fill { position: absolute; inset: 0; user-select: text; }
</style>
