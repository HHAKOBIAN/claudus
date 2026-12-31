<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { isHere, isOpen, partsOf, toAddress } from '../../../shared/web'
import { inFront } from '../docs'
import { tip } from '../keys'
import { active as runs, main, start } from '../run'
import { inBrowser } from '../settings'
import { addAddress, area, bar, focusPage, found, keepPlace, servers, short, still, type WebDoc } from '../web'
import Icon from './Icon.vue'

/** The bar above a website, and the place where its page goes. The page itself is not in this window but above it. */
const props = defineProps<{ doc: WebDoc }>()
const web = computed(() => props.doc.web)
const act = (what: 'back' | 'forward' | 'reload' | 'stop'): void => void window.api.webAct(web.value.id, what)

// ---- Address ----

const typing = ref(false)
const typed = ref('')
const wrong = ref(false)
const field = ref<HTMLInputElement>()
const parts = computed(() => partsOf(web.value.url))
async function edit(): Promise<void> {
  typed.value = web.value.url
  wrong.value = false
  typing.value = true
  await nextTick()
  field.value?.focus()
  field.value?.select()
}
function go(to = typed.value): void {
  const url = toAddress(to)
  wrong.value = !url
  if (!url) return
  typing.value = false
  void window.api.webGo(web.value.id, url)
}
function leave(): void {
  // Without an address there is nothing else to show in its place.
  if (web.value.url) typing.value = false
}
function escape(): void {
  leave()
  if (web.value.url && inFront.value) focusPage()
}

// ---- Find ----

const finding = ref(false)
const query = ref('')
const finder = ref<HTMLInputElement>()
async function find(): Promise<void> {
  if (!web.value.url || web.value.error) return
  finding.value = true
  await nextTick()
  finder.value?.focus()
  finder.value?.select()
}
const look = (forward = true, fresh = false): void => void window.api.webSearch(web.value.id, query.value, forward, fresh)
watch(query, () => { found.value = null; look(true, true) })
function endFind(): void {
  if (!finding.value) return
  finding.value = false
  query.value = ''
  found.value = null
  void window.api.webSearch(web.value.id, '', true, true)
}

// ---- Its place ----

let stop = (): void => {}
onMounted(() => {
  stop = keepPlace()
  Object.assign(bar, { address: () => void edit(), find: () => void find() })
  if (!web.value.url) void edit()
})
onBeforeUnmount(() => {
  stop()
  endFind()
  Object.assign(bar, { address: () => {}, find: () => {} })
})
// A search belongs to the page it was made in.
watch(() => web.value.url, () => { typing.value = !web.value.url; endFind() })
</script>

<template>
  <div class="web">
    <div class="tools" role="toolbar" aria-label="Web page">
      <button class="icon-btn" :title="tip('Back', 'web-back')" aria-label="Back" :disabled="!web.back" @click="act('back')"><Icon name="back" /></button>
      <button class="icon-btn" :title="tip('Forward', 'web-forward')" aria-label="Forward" :disabled="!web.forward" @click="act('forward')"><Icon name="forward" /></button>
      <button v-if="web.loading && !web.waits" class="icon-btn" title="Stop loading" aria-label="Stop loading" @click="act('stop')"><Icon name="close" /></button>
      <button v-else class="icon-btn" :title="tip('Load it again', 'web-reload')" aria-label="Load it again" :disabled="!web.url" @click="act('reload')"><Icon name="refresh" /></button>
      <form v-if="typing" class="address" :class="{ wrong }" @submit.prevent="go()">
        <input ref="field" v-model="typed" type="text" aria-label="Address" placeholder="localhost:3000 or example.com" spellcheck="false" autocomplete="off" autocapitalize="off" :aria-invalid="wrong" @input="wrong = false" @blur="leave" @keydown.esc.stop="escape">
      </form>
      <button v-else class="address" :title="tip(web.url, 'web-address')" aria-label="Address" @click="edit"><span v-if="isOpen(web.url)" class="open" title="Others in the same network can read and change this page">Not secure</span><span class="ellipsis"><strong>{{ parts[0] }}</strong>{{ parts[1] }}</span></button>
      <button class="btn quiet" :title="tip('Add its address to your message', 'mention')" aria-label="Add to message" :disabled="!web.url" @click="addAddress(doc)"><Icon name="mention" /><span class="word">Add to message</span></button>
      <button class="icon-btn" :title="tip('Open it in your browser', 'web-browser')" aria-label="Open it in your browser" :disabled="!web.url" @click="inBrowser(web.url)"><Icon name="out" /></button>
    </div>
    <p v-if="typing && wrong" class="note" role="alert">This is no address. Try something like localhost:3000 or example.com.</p>
    <form v-if="finding" class="find" role="search" aria-label="Find in this page" @submit.prevent="look()" @keydown.esc.stop="endFind(), focusPage()">
      <input ref="finder" v-model="query" type="text" placeholder="Find in this page" aria-label="Find in this page" spellcheck="false" @keydown.shift.enter.prevent="look(false)">
      <span class="dim count" role="status">{{ found ? (found[1] ? `${found[0]} of ${found[1]}` : 'Not found') : '' }}</span>
      <button type="button" class="icon-btn" title="Previous (Shift+Enter)" aria-label="Previous" :disabled="!found?.[1]" @click="look(false)"><Icon name="chevron" class="up" /></button>
      <button type="submit" class="icon-btn" title="Next (Enter)" aria-label="Next" :disabled="!found?.[1]"><Icon name="down" /></button>
      <button type="button" class="icon-btn" title="Close (Esc)" aria-label="Close the search" @click="endFind(), focusPage()"><Icon name="close" /></button>
    </form>
    <div ref="area" class="area" :class="{ page: web.url && !web.error }">
      <img v-if="still" :src="still.url" :style="{ width: still.width, height: still.height }" alt="" draggable="false">
      <div v-if="web.error" class="empty" role="alert">
        <Icon name="warn" />
        <h3>{{ web.error }}</h3>
        <p v-if="web.waits" class="dim">Claudus looks again every few seconds, and shows the page as soon as it is there.</p>
        <div class="row">
          <button v-if="web.waits && main && !runs" class="btn primary" :title="main.command" @click="start(main)"><Icon name="play" />{{ main.name }}</button>
          <button class="btn" @click="act('reload')"><Icon name="refresh" />Try again</button>
          <button class="btn" @click="inBrowser(web.url)"><Icon name="out" />Open in your browser</button>
        </div>
      </div>
      <div v-else-if="!web.url" class="empty">
        <Icon name="globe" />
        <h3>See a website next to the chat</h3>
        <p class="dim">Such as the page Claude is working on. Type its address above.</p>
        <div v-if="servers.length" class="row"><button v-for="s in servers" :key="s" class="btn" @click="go(s)"><span class="dot working" />{{ short(s) }}</button></div>
        <p class="dim small">Websites can't reach Claudus, your chats or your files. They have sign-ins of their own here, apart from your browser.</p>
      </div>
      <p v-else-if="isHere(web.url)" class="sr">{{ web.title }}</p>
    </div>
  </div>
</template>

<style scoped>
.web { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.tools { display: flex; align-items: center; gap: 2px; padding: 0 6px 6px; flex: none; container-type: inline-size; }
.tools .btn { flex: none; height: 26px; font-size: 12px; }
.icon-btn:disabled { opacity: .4; }
.address { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; height: 26px; margin: 0 4px; padding: 0 10px; border-radius: 8px; background: var(--raised); color: var(--dim); font-size: 12px; text-align: left; border: 1px solid transparent; }
.address:hover { background: var(--hover); }
.address strong { font-weight: 500; color: var(--strong); }
form.address { padding: 0; border-color: var(--accent); }
form.address.wrong { border-color: var(--red); }
.address input { flex: 1; min-width: 0; height: 100%; padding: 0 9px; background: none; border: 0; outline: none; color: var(--strong); font: inherit; text-overflow: ellipsis; }
.open { flex: none; color: var(--needs); }
.note { flex: none; padding: 0 14px 8px; font-size: 12px; color: var(--red); }
.find { display: flex; align-items: center; gap: 2px; flex: none; margin: 0 6px 6px; padding: 2px 4px 2px 10px; border-radius: 8px; background: var(--raised); }
.find input { flex: 1; min-width: 0; height: 26px; background: none; border: 0; outline: none; color: var(--strong); font-size: 12px; }
.count { padding: 0 8px; font-size: 12px; font-variant-numeric: tabular-nums; }
.up { transform: rotate(-90deg); }
.area { position: relative; flex: 1; min-height: 0; margin: 0 6px 6px; border-radius: 8px; overflow: hidden; }
.area.page { background: #fff; }
/* It keeps the size the page had, also while an edge is dragged. */
.area img { position: absolute; top: 0; left: 0; max-width: none; }
.empty { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px; text-align: center; color: var(--dim); overflow-y: auto; }
.empty h3 { max-width: 460px; font-weight: 600; color: var(--strong); overflow-wrap: anywhere; }
.empty p { max-width: 420px; }
.row { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 8px 0; }
.small { font-size: 12px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
@container (max-width: 520px) { .word { display: none; } }
</style>
