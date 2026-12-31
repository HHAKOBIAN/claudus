<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { active, goOnline, models, nameOf, seen, type Doc } from '../docs'
import { MarkdownFile } from '../Markdown'
import { inBrowser, settings } from '../settings'
import Icon from './Icon.vue'

/** A picture, a PDF, a page or a Markdown file in a tab. Each has its own viewer, which keeps its place while another tab is on top. */
const props = defineProps<{ doc: Doc }>()
const view = computed(() => props.doc.view!)
const name = computed(() => nameOf(props.doc))

// ---- Pictures ----

const area = ref<HTMLElement>()
const room = ref({ w: 0, h: 0 })
const own = ref({ w: 0, h: 0 })
const failed = ref(false)
/** 0 means as large as fits. */
const chosen = ref(0)
const EDGE = 48
const fit = computed(() => (own.value.w ? Math.min(1, (room.value.w - EDGE) / own.value.w, (room.value.h - EDGE) / own.value.h) : 1))
const zoom = computed(() => chosen.value || Math.max(0.01, fit.value))
const STEPS = [0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 16]

function loaded(e: Event): void {
  const i = e.target as HTMLImageElement
  // A drawing without a size of its own.
  own.value = { w: i.naturalWidth || 512, h: i.naturalHeight || 512 }
  failed.value = false
}
/** at: this point of the picture stays under the pointer. */
function zoomTo(to: number, at?: { x: number; y: number }): void {
  const a = area.value
  if (!a) return
  const box = a.getBoundingClientRect()
  const p = at ? { x: at.x - box.left, y: at.y - box.top } : { x: a.clientWidth / 2, y: a.clientHeight / 2 }
  const before = zoom.value
  const point = { x: (a.scrollLeft + p.x) / a.scrollWidth, y: (a.scrollTop + p.y) / a.scrollHeight }
  chosen.value = to && Math.min(32, Math.max(0.02, to))
  if (zoom.value === before) return
  void nextTick(() => {
    a.scrollLeft = point.x * a.scrollWidth - p.x
    a.scrollTop = point.y * a.scrollHeight - p.y
  })
}
const step = (by: 1 | -1): void => zoomTo((by > 0 ? STEPS.find((s) => s > zoom.value * 1.01) : STEPS.findLast((s) => s < zoom.value * 0.99)) ?? zoom.value)
/** Two fingers on a trackpad arrive as a wheel with Ctrl. */
function wheel(e: WheelEvent): void {
  if (!e.ctrlKey && !e.metaKey) return
  e.preventDefault()
  zoomTo(zoom.value * Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) / 100), e)
}
const held = ref(false)
function drag(e: PointerEvent): void {
  const a = area.value
  if (!a || e.button !== 0) return
  a.setPointerCapture(e.pointerId)
  const from = { x: a.scrollLeft + e.clientX, y: a.scrollTop + e.clientY }
  const move = (m: PointerEvent): void => { a.scrollLeft = from.x - m.clientX; a.scrollTop = from.y - m.clientY }
  held.value = true
  a.addEventListener('pointermove', move)
  a.addEventListener('lostpointercapture', () => { a.removeEventListener('pointermove', move); held.value = false }, { once: true })
}
function key(e: KeyboardEvent): void {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const run = { '+': () => step(1), '=': () => step(1), '-': () => step(-1), '0': () => zoomTo(0), '1': () => zoomTo(1) }[e.key]
  if (!run) return
  e.preventDefault()
  run()
}
let observer: ResizeObserver | undefined
onMounted(() => {
  if (!area.value) return
  observer = new ResizeObserver(([e]) => { if (e.contentRect.width) room.value = { w: e.contentRect.width, h: e.contentRect.height } })
  observer.observe(area.value)
})
onBeforeUnmount(() => observer?.disconnect())
// The keys for its size work at once. A message that is being written next to it keeps the keyboard.
watch(() => seen.value === props.doc && active.value === props.doc, (on) => {
  if (on) void nextTick(() => { if (!document.activeElement?.closest('.composer') || !document.activeElement.checkVisibility()) area.value?.focus({ preventScroll: true }) })
}, { immediate: true, flush: 'post' })
watch(() => view.value.url, () => { failed.value = false })

// ---- Markdown ----

/** What is in the editor, so what was written there and not saved yet shows too. */
const text = ref('')
if (view.value.look === 'markdown') {
  const model = models.get(props.doc.key)?.model
  let timer: ReturnType<typeof setTimeout> | undefined
  text.value = model?.getValue() ?? ''
  const changes = model?.onDidChangeContent(() => { timer ??= setTimeout(() => { timer = undefined; if (!model.isDisposed()) text.value = model.getValue() }, 120) })
  onBeforeUnmount(() => { changes?.dispose(); clearTimeout(timer) })
}

// ---- Pages and PDFs ----

const frame = ref<HTMLIFrameElement>()
const inView = computed(() => seen.value === props.doc)
const address = computed(() => (view.value.look === 'pdf' ? `${view.value.url}#navpanes=0&view=FitH` : view.value.look === 'page' ? view.value.url : ''))
const src = ref<string>()
const turn = ref(0)
let loading = false
let moved = false
/** Chromium can leave a page empty that loads just when it comes into view. So it comes into view first, and loads then. */
async function load(): Promise<void> {
  await nextTick()
  if (!inView.value || !frame.value || !address.value || src.value === address.value) return
  // Makes it take its place now, and not together with the loading.
  frame.value.getBoundingClientRect()
  loading = true
  moved = false
  src.value = address.value
}
function arrived(): void {
  if (!src.value) return
  loading = false
  if (!moved) return
  // It was hidden or shown in the middle of it, so it starts again in a new frame.
  moved = false
  src.value = undefined
  turn.value++
  void load()
}
watch([inView, address], ([now], [before]) => { moved ||= loading && now !== before; void load() }, { immediate: true, flush: 'post' })

const later = ref(false)
const some = computed(() => {
  const h = view.value.hosts
  return h.length > 3 ? `${h.slice(0, 2).join(', ')} and ${h.length - 2} others` : h.join(' and ')
})
const claude = (): void => void (props.doc.page && inBrowser(props.doc.page))
</script>

<template>
  <div class="viewer">
    <template v-if="view.look === 'image'">
      <div ref="area" class="area" :class="{ held, moves: zoom > fit }" tabindex="0" :aria-label="`Picture ${name}`" @wheel="wheel" @pointerdown="drag" @keydown="key" @dblclick="zoomTo(chosen || fit === 1 ? 0 : 1, $event)">
        <p v-if="failed" class="empty">This picture can't be shown. The file may be damaged, or not finished yet.</p>
        <img v-show="!failed" :src="view.url" :alt="name" draggable="false" :class="{ sharp: zoom >= 3 }" :style="own.w ? { width: `${own.w * zoom}px`, height: `${own.h * zoom}px` } : {}" @load="loaded" @error="failed = true" />
      </div>
      <div v-if="!failed" class="zoom" role="group" aria-label="Zoom">
        <span class="size">{{ own.w }} × {{ own.h }}</span>
        <button class="icon-btn" title="Smaller (−)" aria-label="Smaller" @click="step(-1)"><Icon name="minus" /></button>
        <button class="now" title="Show it at its own size (1)" @click="zoomTo(1)">{{ Math.round(zoom * 100) }}%</button>
        <button class="icon-btn" title="Larger (+)" aria-label="Larger" @click="step(1)"><Icon name="plus" /></button>
        <button class="fit" :class="{ on: !chosen }" title="Show all of it (0)" :aria-pressed="!chosen" @click="zoomTo(0)">Fit</button>
      </div>
    </template>
    <div v-else-if="view.look === 'markdown'" ref="area" class="paper" :style="{ fontSize: `${settings.codeSize}px` }" tabindex="0" :aria-label="`Formatted ${name}`">
      <p v-if="!text.trim()" class="empty">This file is empty.</p>
      <MarkdownFile v-else :text="text" :root="doc.root" :path="doc.path" />
    </div>
    <!-- The reader of Chromium. It does not start in a sandboxed frame, and this address only ever gives a PDF. -->
    <iframe v-else-if="view.look === 'pdf'" ref="frame" :key="turn" class="frame" :src="src" :title="name" @load="arrived" />
    <template v-else>
      <div v-if="view.hosts.length && !view.online && !later" class="ask" role="status">
        <span>This page wants to load parts from {{ some }}. Without them it can look different.</span>
        <button class="btn" @click="goOnline(doc)">Load them</button>
        <button class="btn quiet" @click="later = true">Not now</button>
      </div>
      <div v-if="view.cloud && doc.page" class="ask" role="status">
        <span>Some of this page, such as saved data, only works on claude.ai.</span>
        <button class="btn" @click="claude">Open on claude.ai</button>
      </div>
      <!-- It has an origin of its own, so with "allow-same-origin" it can remember things and still not reach this window. -->
      <iframe ref="frame" :key="turn" class="frame page" :src="src" :title="name" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" @load="arrived" />
    </template>
  </div>
</template>

<style scoped>
.viewer { position: absolute; inset: 0; display: flex; flex-direction: column; }
.area { flex: 1; min-height: 0; display: grid; overflow: auto; outline: none; background: var(--window); }
.area.moves { cursor: grab; }
.area.held { cursor: grabbing; }
/* The squares show where a picture is see-through. */
img { margin: auto; max-width: none; border-radius: 3px; background: repeating-conic-gradient(var(--raised) 0 25%, var(--panel) 0 50%) 50% / 18px 18px; box-shadow: 0 0 0 1px var(--line), 0 10px 40px #0005; }
.sharp { image-rendering: pixelated; }
.paper { flex: 1; min-height: 0; overflow: auto; outline: none; user-select: text; padding: 26px clamp(18px, 5%, 56px) 60px; }
.empty { margin: auto; padding: 24px; color: var(--dim); text-align: center; }
.zoom { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); display: flex; align-items: center; gap: 2px; padding: 4px; border: 1px solid var(--line); border-radius: 11px; background: var(--raised); box-shadow: 0 8px 28px #0005; font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.size { padding: 0 9px 0 8px; margin-right: 3px; color: var(--dim); border-right: 1px solid var(--line); }
.now { min-width: 48px; height: 28px; border-radius: 7px; text-align: center; color: var(--strong); }
.fit { height: 28px; padding: 0 10px; border-radius: 7px; color: var(--dim); }
.now:hover, .fit:hover { background: var(--hover); }
.fit.on { background: var(--control); color: var(--strong); }
.frame { flex: 1; min-height: 0; width: 100%; border: 0; background: var(--window); }
.frame.page { background: #fff; }
.ask { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; flex: none; padding: 7px 8px 7px 14px; font-size: 12px; border-bottom: 1px solid var(--line); background: var(--raised); }
.ask span { flex: 1 1 220px; overflow-wrap: anywhere; }
.ask .btn { height: 26px; font-size: 12px; }
</style>
