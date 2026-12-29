<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { active, editorRef, inFront, keepMine, models, reload, save, toggleDiff } from '../docs'
import { editorOptions, monaco, textSize } from '../monaco'
import { settings } from '../settings'
import { askAbout, mention } from '../mention'
import FileTabs from './FileTabs.vue'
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
    // It came on top of the chat, so the keys go here now.
    watch(inFront, (on) => { if (on) void nextTick(() => editorRef.value?.focus()) }, { immediate: true, flush: 'post' }),
    watch(() => settings.codeSize, () => { plain.updateOptions(textSize()); diff.updateOptions(textSize()) })
  ]
  stopWatching = () => stops.forEach((stop) => stop())
})
onBeforeUnmount(() => { stopWatching?.(); editorRef.value = null; plain?.dispose(); diff?.dispose() })
</script>

<template>
  <section class="island editor" aria-label="Editor">
    <FileTabs />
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
.tools { display: flex; align-items: center; gap: 2px; padding: 0 6px 4px 14px; flex: none; container-type: inline-size; }
.path { flex: 1; font-size: 12px; direction: rtl; text-align: left; unicode-bidi: plaintext; }
.tools .btn { height: 26px; font-size: 12px; }
@container (max-width: 380px) { .path { visibility: hidden; } }
.conflict { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 2px 8px 6px; padding: 8px 8px 8px 12px; border-radius: 8px; background: var(--needs-soft); color: var(--strong); }
.conflict span { flex: 1 1 180px; }
.host { position: relative; flex: 1; min-height: 0; }
.fill { position: absolute; inset: 0; user-select: text; }
</style>
