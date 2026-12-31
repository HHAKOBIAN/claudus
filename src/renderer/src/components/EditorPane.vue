<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { isFull, sizeText } from '../../../shared/paths'
import { allow, askToFix, asksFor, format, formatter } from '../code'
import { active, editor, editorRef, inFront, keepMine, models, reload, save, showText, tabs, toggleDiff } from '../docs'
import { editorOptions, monaco, reading, textSize } from '../monaco'
import { inBrowser, settings } from '../settings'
import { ASKS, askAbout, mention } from '../mention'
import { savePath } from '../paths'
import { isWeb } from '../web'
import { tip } from '../keys'
import FileTabs from './FileTabs.vue'
import Icon from './Icon.vue'
import Problems from './Problems.vue'
import Viewer from './Viewer.vue'
import WebPage from './WebPage.vue'

const plainEl = ref<HTMLElement>()
const diffEl = ref<HTMLElement>()
const host = ref<HTMLElement>()
let plain: monaco.editor.IStandaloneCodeEditor
let diff: monaco.editor.IStandaloneDiffEditor
const views = new Map<string, monaco.editor.ICodeEditorViewState | null>()
let shown: string | undefined
/** A website is on top. It has a bar of its own. */
const web = computed(() => (isWeb(active.value) ? active.value : null))
/** How the file looks is on screen, and not its text. */
const looking = computed(() => !!active.value?.view && !active.value.code)
const fullPath = computed(() => { const d = active.value; return !d || d.page ? '' : isFull(d.path) ? d.path : `${d.root}/${d.path}` })
const onClaude = (): void => void (active.value?.page && inBrowser(active.value.page))
const WAYS = { image: ['Picture', 'Code'], pdf: ['PDF', 'Text'], page: ['Page', 'Code'], markdown: ['Formatted', 'Text'] }
const ways = computed(() => WAYS[active.value?.view?.look ?? 'page'])
const isMarkdown = computed(() => active.value?.view?.look === 'markdown')
/** Goes to the other way of looking at it. In Markdown, to the same place in the text. */
async function turn(text: boolean): Promise<void> {
  const doc = active.value
  if (!doc || doc.code === text) return
  const parts = (): HTMLElement[] => [...host.value!.querySelectorAll<HTMLElement>('.paper [data-line]')].filter((e) => e.offsetParent)
  const line = (e?: HTMLElement): number => Number(e?.dataset.line ?? 1)
  const top = host.value!.getBoundingClientRect().top
  const at = !isMarkdown.value ? 0 : text ? line(parts().find((e) => e.getBoundingClientRect().bottom > top + 8)) : editorRef.value?.getVisibleRanges()[0]?.startLineNumber ?? 1
  showText(doc, text)
  await nextTick()
  if (!at) return
  if (text) editorRef.value?.setScrollTop(at === 1 ? 0 : editorRef.value.getTopForLineNumber(at))
  else if (at > 1) parts().findLast((e) => line(e) <= at)?.scrollIntoView({ block: 'start' })
}
editor.turn = (text) => void turn(text)

function show(): void {
  if (shown && !diffShown) views.set(shown, plain.saveViewState())
  const doc = active.value
  const m = doc && !looking.value && models.get(doc.key)
  if (!doc || !m) {
    plain.setModel(null)
    diff.setModel(null)
    editorRef.value = null
    shown = undefined
    return
  }
  const readOnly = doc.gone || !!doc.fixed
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
  plain = monaco.editor.create(plainEl.value, { ...editorOptions, ...reading(true), ...textSize(), model: null })
  diff = monaco.editor.createDiffEditor(diffEl.value, {
    ...editorOptions, ...reading(false), ...textSize(), renderSideBySide: false, hideUnchangedRegions: { enabled: true }, renderOverviewRuler: false
  })
  for (const e of [plain, diff.getModifiedEditor()]) {
    e.addAction({
      id: 'claudus.save', label: 'Save',
      run: () => { if (active.value) void save(active.value) }
    })
    e.addAction({
      id: 'claudus.mention', label: 'Add to the Message', contextMenuGroupId: 'navigation', contextMenuOrder: 0,
      run: () => void mention()
    })
    for (const [i, [id, label, text]] of ASKS.entries()) e.addAction({ id: `claudus.${id}`, label, contextMenuGroupId: 'navigation', contextMenuOrder: i + 1, run: () => (id === 'fix' ? askToFix() : askAbout(text)) })
  }
  const stops = [
    watch([() => active.value?.key, () => active.value?.diff, looking], show, { immediate: true, flush: 'post' }),
    // It came on top of the chat, so the keys go here now.
    watch(inFront, (on) => { if (on) void nextTick(() => editorRef.value?.focus()) }, { immediate: true, flush: 'post' }),
    watch(() => [settings.brackets, settings.sticky, settings.map], () => { plain.updateOptions(reading(true)); diff.updateOptions(reading(false)) }),
    watch(() => settings.codeSize, () => { plain.updateOptions(textSize()); diff.updateOptions(textSize()) })
  ]
  stopWatching = () => stops.forEach((stop) => stop())
})
onBeforeUnmount(() => { editor.turn = () => {}; stopWatching?.(); editorRef.value = null; plain?.dispose(); diff?.dispose() })
</script>

<template>
  <section class="island editor" aria-label="Editor">
    <FileTabs />
    <WebPage v-if="web" :key="web.key" :doc="web" />
    <div v-else-if="active" class="tools">
      <span class="ellipsis dim path" :title="active.path">{{ active.path }}</span>
      <span v-if="looking" class="dim size">{{ sizeText(active.view!.size) }}</span>
      <Problems v-if="!looking" />
      <button v-if="active.dirty" class="btn primary" :title="tip('Save', 'save')" @click="save(active)">Save</button>
      <div v-if="active.view && active.text" class="which" role="radiogroup" aria-label="What to show"><button role="radio" :aria-checked="looking" @click="turn(false)">{{ ways[0] }}</button><button role="radio" :aria-checked="!looking" @click="turn(true)">{{ ways[1] }}</button></div>
      <button v-if="formatter" class="btn quiet" :title="tip(formatter.name ? `Format it with ${formatter.name}` : 'Format it', 'format')" aria-label="Format" @click="format"><Icon name="format" /><span class="word">Format</span></button>
      <button v-if="active.text && !looking && !active.fixed" class="btn quiet" :class="{ on: active.diff }" :disabled="active.gone" :title="active.gone ? 'This file was deleted' : tip('Compare with the last commit', 'diff')" :aria-pressed="active.diff" aria-label="Show changes" @click="toggleDiff(active)"><Icon name="diff" /><span class="word">Show changes</span></button>
      <button v-if="looking && fullPath && (!isMarkdown || active.fixed)" class="btn quiet" title="Choose where to put a copy of it" @click="savePath(fullPath)"><Icon name="save" />Save a copy…</button>
      <button v-if="active.page" class="btn quiet" title="Open it in your browser" @click="onClaude"><Icon name="out" />Open on claude.ai</button>
      <button v-else class="btn quiet" :title="tip('Add this file, or the lines you selected, to your message', 'mention')" aria-label="Add to message" @click="mention"><Icon name="mention" /><span class="word">Add to message</span></button>
    </div>
    <div v-if="active?.conflict" class="conflict" role="alert">
      <span>This file changed on disk while you were editing it.</span>
      <button class="btn" @click="reload(active)">Use the disk version</button>
      <button class="btn" @click="keepMine(active)">Keep mine</button>
    </div>
    <div v-if="asksFor && !looking" class="conflict tools-ask" role="group" aria-label="Tools of this project">
      <span>This project has {{ asksFor }}. Use {{ asksFor.includes(' and ') ? 'them' : 'it' }} here? <small>Settings of a project can run code, also when Claude changed them.</small></span>
      <button class="btn" @click="allow(false)">No</button>
      <button class="btn primary" @click="allow(true)">Use {{ asksFor.includes(' and ') ? 'them' : 'it' }}</button>
    </div>
    <div v-show="!web" ref="host" class="host">
      <div v-show="active && !looking && !active.diff" ref="plainEl" class="fill" />
      <div v-show="!looking && active?.diff" ref="diffEl" class="fill" />
      <Viewer v-for="d in tabs.filter((x) => x.view && !x.code)" v-show="d === active" :key="d.key" :doc="d" />
    </div>
  </section>
</template>

<style scoped>
.editor { display: flex; flex-direction: column; }
.tools { display: flex; align-items: center; gap: 2px; padding: 0 6px 4px 14px; flex: none; container-type: inline-size; }
.path { flex: 1; font-size: 12px; direction: rtl; text-align: left; unicode-bidi: plaintext; }
.tools .btn { height: 26px; font-size: 12px; }
.size { padding: 0 8px; font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.which { display: flex; gap: 2px; flex: none; margin: 0 4px; padding: 2px; border-radius: 8px; background: var(--raised); }
.which button { height: 22px; padding: 0 9px; border-radius: 6px; font-size: 12px; color: var(--dim); }
.which button:hover { color: var(--strong); }
.which [aria-checked='true'] { background: var(--control-hover); color: var(--strong); }
@container (max-width: 380px) { .path { visibility: hidden; } }
/* Where there is no room for these words, the icons are enough. */
@container (max-width: 560px) { .which ~ .btn .word { display: none; } }
@container (max-width: 520px) { .tools .word { display: none; } }
.conflict { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 2px 8px 6px; padding: 8px 8px 8px 12px; border-radius: 8px; background: var(--needs-soft); color: var(--strong); }
.conflict span { flex: 1 1 180px; }
.tools-ask { background: var(--raised); }
.tools-ask small { display: block; font-size: 12px; color: var(--dim); }
.host { position: relative; flex: 1; min-height: 0; }
.fill { position: absolute; inset: 0; user-select: text; }
</style>
