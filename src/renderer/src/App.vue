<script setup lang="ts">
import { computed, defineAsyncComponent, reactive, ref, watch } from 'vue'
import { startAccount } from './account'
import { act } from './actions'
import AccountMenu from './components/AccountMenu.vue'
import AgentList from './components/AgentList.vue'
import BreakCard from './components/BreakCard.vue'
import Conversation from './components/Conversation.vue'
import Extensions from './components/Extensions.vue'
import FilesPanel from './components/FilesPanel.vue'
import Help from './components/Help.vue'
import Modal from './components/Modal.vue'
import Icon from './components/Icon.vue'
import OpenFolder from './components/OpenFolder.vue'
import Palette from './components/Palette.vue'
import RunButton from './components/RunButton.vue'
import PathMenu from './components/PathMenu.vue'
import RunPanel from './components/RunPanel.vue'
import Search from './components/Search.vue'
import Settings from './components/Settings.vue'
import Setup from './components/Setup.vue'
import Shells from './components/Shells.vue'
import Spend from './components/Spend.vue'
import SpeechPicker from './components/SpeechPicker.vue'
import TuneUp from './components/TuneUp.vue'
import UpdateButton from './components/UpdateButton.vue'
import { inFront, sharing, tabs } from './docs'
import { keyText, MAC, startKeys, tip } from './keys'
import { settings } from './settings'
import { startSpeech } from './speech'
import { answers, needsYou, state, toast } from './store'
import { startUpdates } from './updates'
import { giveBack, gripping, onScreen } from './web'
import { brief } from '../../shared/web'

if (!settings.guided && state.alone) state.overlay = 'setup'
startAccount()
startUpdates()
startSpeech()

const EditorPane = defineAsyncComponent(() => import('./components/EditorPane.vue'))

const size = reactive({ agents: 250, editor: 0.42, split: 0.5, files: 260, shell: 240 })
try {
  Object.assign(size, JSON.parse(localStorage.getItem('sizes') ?? '{}'))
} catch { /* Start with the default sizes. */ }
const desk = ref<HTMLElement>()
const editing = computed(() => tabs.value.length > 0)
/** The file panel at the right, with the space before it. */
const aside = computed(() => (state.showFiles ? size.files + 6 : 0))
/** Where the open file is, which only depends on the settings and the sizes. The chat and its terminals stay as they are. */
const place = computed(() => ({
  beside: { flex: 'none', width: `calc((100% + ${aside.value}px) * ${size.editor})`, maxWidth: 'max(50%, calc(100% - 386px))' },
  split: { flex: 'none', height: `${size.split * 100}%`, maxHeight: 'calc(100% - 200px)' },
  tab: { position: 'absolute' as const, inset: '0' },
  over: { position: 'absolute' as const, inset: `0 0 0 ${-size.agents - 6}px`, zIndex: 2 }
})[settings.files])
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

function drag(e: PointerEvent, what: keyof typeof size): void {
  const start = { x: e.clientX, y: e.clientY, v: size[what] }
  const el = e.currentTarget as HTMLElement
  el.setPointerCapture(e.pointerId)
  gripping.value = true
  const move = (m: PointerEvent): void => {
    const dx = m.clientX - start.x
    if (what === 'agents') size.agents = clamp(start.v + dx, 180, 420)
    else if (what === 'files') size.files = clamp(start.v - dx, 190, 640)
    else if (what === 'shell') size.shell = clamp(start.v - (m.clientY - start.y), 110, innerHeight - 260)
    else if (what === 'split') size.split = clamp(start.v + (m.clientY - start.y) / (desk.value?.offsetHeight ?? 600), 0.2, 0.8)
    else size.editor = clamp(start.v - dx / ((desk.value?.offsetWidth ?? 1000) + aside.value), 0.25, 0.75)
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('lostpointercapture', () => {
    el.removeEventListener('pointermove', move)
    gripping.value = false
    localStorage.setItem('sizes', JSON.stringify(size))
  }, { once: true })
}

window.api.onMenu((action) => act(action))
startKeys(act, giveBack)
// A page or a PDF in a tab wants to go there. It doesn't get to do that by itself.
window.api.onLink((url) => toast(`Open ${brief(url)}${settings.browser === 'claudus' ? '' : ' in your browser'}?`, { label: 'Open', run: () => void window.api.openLink(url) }))

/** On top of an open window too, which would else cover it. */
const toastEl = ref<HTMLElement>()
watch(() => state.toast, () => {
  toastEl.value?.hidePopover()
  if (state.toast) toastEl.value?.showPopover()
}, { flush: 'post' })
function doToast(): void {
  const run = state.toast?.action?.run
  state.toast = null
  run?.()
}
</script>

<template>
  <div class="app" :class="{ mac: MAC }">
    <header class="bar">
      <button v-if="needsYou.length" class="wait" :title="tip('Go to the next one', 'next')" @click="act('next')"><span class="dot needs" />{{ needsYou.length === 1 ? '1 agent needs you' : `${needsYou.length} agents need you` }}</button>
      <button v-else-if="answers.length" class="wait calm" :title="tip('Go to the next one', 'next')" @click="act('next')"><span class="dot ready" />{{ answers.length === 1 ? '1 new answer' : `${answers.length} new answers` }}</button>
      <button class="find" @click="act('commands')"><Icon name="search" /><span>Commands and files</span><kbd v-if="keyText('commands')">{{ keyText('commands') }}</kbd></button>
      <span class="gap" />
      <UpdateButton />
      <RunButton />
      <AccountMenu />
      <button class="btn quiet" :title="tip('Checks that make Claude Code cheaper and better', 'tune-up')" @click="act('tune-up')"><Icon name="tune" /><span class="label">Tune up</span></button>
      <button class="btn quiet" :class="{ on: state.showTerminal }" :title="tip('Terminal', 'terminal')" :aria-pressed="state.showTerminal" @click="act('terminal')"><Icon name="terminal" /><span class="label">Terminal</span></button>
      <button class="btn quiet" :class="{ on: state.showFiles }" :title="tip('Files', 'files')" :aria-pressed="state.showFiles" @click="act('files')"><Icon name="files" /><span class="label">Files</span></button>
    </header>

    <div class="work">
      <AgentList :class="{ behind: inFront && settings.files === 'over' }" :style="{ width: size.agents + 'px' }" />
      <div class="grip v" @pointerdown="drag($event, 'agents')" />
      <div class="right">
        <div class="top">
          <div ref="desk" class="desk" :class="{ split: editing && settings.files === 'split', behind: state.large }">
            <Conversation class="grow" :class="{ behind: inFront }" />
            <template v-if="editing">
              <div v-if="settings.files === 'beside'" class="grip v" @pointerdown="drag($event, 'editor')" />
              <div v-else-if="settings.files === 'split'" class="grip h" @pointerdown="drag($event, 'split')" />
              <EditorPane v-show="!sharing || inFront" :style="place" />
            </template>
          </div>
          <template v-if="state.showFiles">
            <div v-show="!state.large" class="grip v" @pointerdown="drag($event, 'files')" />
            <FilesPanel :class="{ large: state.large }" :style="{ width: size.files + 'px', flex: 'none' }" />
          </template>
        </div>
        <div v-show="state.showTerminal" class="grip h" @pointerdown="drag($event, 'shell')" />
        <Shells v-show="state.showTerminal" :style="{ height: size.shell + 'px', flex: 'none' }" />
      </div>
    </div>

    <Palette v-if="state.overlay === 'commands' || state.overlay === 'files'" />
    <TuneUp v-if="state.overlay === 'tune'" />
    <Search v-if="state.overlay === 'search'" />
    <Spend v-if="state.overlay === 'spend'" />
    <Settings v-if="state.overlay === 'settings'" />
    <Extensions v-if="state.overlay === 'extensions'" />
    <Help v-if="state.overlay === 'help'" />
    <Modal v-if="state.overlay === 'speech'" title="What is said in your videos" @close="state.overlay === 'speech' && (state.overlay = null)"><SpeechPicker /></Modal>
    <Setup v-if="state.overlay === 'setup'" />
    <OpenFolder v-if="state.opening" />
    <RunPanel />
    <PathMenu />
    <BreakCard v-if="inFront && settings.files === 'over'" over />
    <div v-if="state.toast" ref="toastEl" popover="manual" class="toast" :class="{ up: onScreen }" role="status">
      <span>{{ state.toast.text }}</span><button v-if="state.toast.action" class="btn" @click="doToast">{{ state.toast.action.label }}</button>
    </div>
  </div>
</template>

<style scoped>
.app { height: 100%; display: flex; flex-direction: column; padding: 0 8px 8px; }
.bar { display: flex; align-items: center; gap: 6px; height: 44px; flex: none; padding-left: 8px; -webkit-app-region: drag; }
.mac .bar { padding-left: 80px; }
.bar button { -webkit-app-region: no-drag; }
.bar :deep(button) { -webkit-app-region: no-drag; }
/* The page gets no clicks from a place that drags the window, so a click there could not close a menu. */
.app:has(.menu:popover-open) .bar { -webkit-app-region: no-drag; }
.gap { flex: 1; }
/* Only the search gets smaller in a small window. */
.bar > :not(.find, .gap) { flex: none; }
.find { display: flex; align-items: center; gap: 7px; flex: 0 1 260px; min-width: 120px; height: 28px; padding: 0 6px 0 8px; border-radius: 8px; background: var(--panel); color: var(--dim); white-space: nowrap; overflow: hidden; }
.find > * { flex: none; }
.find span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; text-align: left; }
.find:hover { background: var(--hover); color: var(--text); }
.wait { display: flex; align-items: center; gap: 7px; height: 28px; padding: 0 11px; border-radius: 8px; background: var(--needs-soft); color: var(--needs); white-space: nowrap; }
.wait.calm { background: var(--panel); color: var(--text); }
.wait.calm:hover { background: var(--hover); color: var(--strong); }
@media (max-width: 1240px) { .label { display: none; } }
.work { flex: 1; min-height: 0; display: flex; }
.work > nav { flex: none; }
.right { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.top { position: relative; flex: 1; min-height: 0; display: flex; }
.top > .large { position: absolute; inset: 0; width: auto !important; }
.grow { flex: 1; }
.desk { position: relative; flex: 1; min-width: 0; display: flex; }
/* One window, with the file on top and the chat under it. */
.desk.split { flex-direction: column-reverse; border-radius: var(--radius); background: var(--panel); overflow: hidden; }
.desk.split > .island { border-radius: 0; }
.desk.split > .grip { margin: 0; background: linear-gradient(var(--line), var(--line)) center / 100% 1px no-repeat; }
/* It keeps its size, so that nothing in it has to be drawn again. */
.behind { visibility: hidden; }
.grip { flex: none; touch-action: none; }
.grip.v { width: 6px; cursor: col-resize; }
.grip.h { height: 6px; cursor: row-resize; }
.toast { -webkit-app-region: no-drag; position: fixed; inset: auto auto 22px 50%; margin: 0; transform: translateX(-50%); display: flex; align-items: center; gap: 14px; max-width: min(620px, 90vw); padding: 10px 14px; border-radius: 10px; background: var(--control); border: 1px solid var(--line); color: var(--strong); box-shadow: 0 10px 34px #0006; z-index: 20; }
/* A website is above everything in this window, so it would hide what is said down there. */
.toast.up { inset: 5px auto auto 50%; padding: 6px 8px 6px 14px; }
</style>
