<script setup lang="ts">
import { computed, defineAsyncComponent, reactive, ref, watch } from 'vue'
import { bucketOf } from '../../shared/sessions'
import { startAccount } from './account'
import AccountMenu from './components/AccountMenu.vue'
import AgentList from './components/AgentList.vue'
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
import Settings from './components/Settings.vue'
import Setup from './components/Setup.vue'
import Shells from './components/Shells.vue'
import SpeechPicker from './components/SpeechPicker.vue'
import TuneUp from './components/TuneUp.vue'
import UpdateButton from './components/UpdateButton.vue'
import { closeDoc, cycle, inFront, save, seen, sharing, tabs } from './docs'
import { newChat } from './chat'
import { openBranches, openCommit, perform, push } from './git'
import { mention } from './mention'
import { act as runTask, stopUsual } from './run'
import { settings } from './settings'
import { startSpeech } from './speech'
import { checkRepo, endChat, needsYou, nextWaiting, selected, state, toast, toggleTerminal, type Overlay } from './store'
import { checkUpdates, startUpdates } from './updates'
import { openProject } from './windows'

if (!settings.guided && state.alone) state.overlay = 'setup'
startAccount()
startUpdates()
startSpeech()

const EditorPane = defineAsyncComponent(() => import('./components/EditorPane.vue'))
const mac = window.api.platform === 'darwin'
const mod = mac ? '⌘' : 'Ctrl+Shift+'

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
    localStorage.setItem('sizes', JSON.stringify(size))
  }, { once: true })
}

/** These can hold something typed or half done, so another one doesn't replace them. */
const busy = (): boolean => state.overlay === 'extensions' || state.overlay === 'setup'
const show = (o: Overlay): void => { if (!busy()) state.overlay = o }
const inRepo = (fn: () => unknown): void => void (state.repo.isRepo ? fn() : toast('Open a folder with a git repository first.'))

window.api.onMenu((action) => {
  switch (action) {
    case 'new-chat': return void (busy() || ((state.overlay = null), newChat()))
    case 'open-folder': return void openProject()
    case 'go-to-file': return show('files')
    case 'commands': return show('commands')
    case 'tune-up': return show('tune')
    case 'mention': return void mention()
    case 'next': return nextWaiting()
    case 'end-chat': return void (selected.value && bucketOf(selected.value) === 'ready' ? endChat(selected.value) : toast('Only a chat that is ready can be marked as ended.'))
    case 'settings': return show('settings')
    case 'extensions': return show('extensions')
    case 'help': return show('help')
    case 'setup': return show('setup')
    case 'next-tab': return cycle(1)
    case 'previous-tab': return cycle(-1)
    case 'updates': return void checkUpdates()
    case 'terminal': return toggleTerminal()
    case 'run': case 'build': case 'test': return void runTask(action)
    case 'stop-run': return stopUsual()
    case 'git-commit': return inRepo(openCommit)
    case 'git-pull': return inRepo(() => perform('pull'))
    case 'git-push': return inRepo(push)
    case 'git-branch': return inRepo(openBranches)
    case 'git-check': return inRepo(checkRepo)
    case 'files': return void (state.showFiles = !state.showFiles)
    case 'save': return void (seen.value && save(seen.value))
    case 'close-file': return void (seen.value && closeDoc(seen.value))
  }
})
// A page or a PDF in a tab wants to go there. It doesn't get to do that by itself.
window.api.onLink((url) => toast(`Open ${url.length > 90 ? `${url.slice(0, 90)}…` : url} in your browser?`, { label: 'Open', run: () => void window.api.openLink(url) }))

/** On top of an open window too, which would else cover it. */
const toastEl = ref<HTMLElement>()
watch(() => state.toast, () => {
  toastEl.value?.hidePopover()
  if (state.toast) toastEl.value?.showPopover()
}, { flush: 'post' })
function act(): void {
  const run = state.toast?.action?.run
  state.toast = null
  run?.()
}
</script>

<template>
  <div class="app" :class="{ mac }">
    <header class="bar">
      <button v-if="needsYou.length" class="wait" :title="`Go to the next one (${mod}J)`" @click="nextWaiting"><span class="dot needs" />{{ needsYou.length === 1 ? '1 agent needs you' : `${needsYou.length} agents need you` }}</button>
      <button class="find" @click="show('commands')"><Icon name="search" /><span>Commands and files</span><kbd>{{ mod }}K</kbd></button>
      <span class="gap" />
      <UpdateButton />
      <RunButton />
      <AccountMenu />
      <button class="btn quiet" title="Checks that make Claude Code cheaper and better" @click="show('tune')"><Icon name="tune" /><span class="label">Tune up</span></button>
      <button class="btn quiet" :class="{ on: state.showTerminal }" title="Terminal (Ctrl+`)" :aria-pressed="state.showTerminal" @click="toggleTerminal"><Icon name="terminal" /><span class="label">Terminal</span></button>
      <button class="btn quiet" :class="{ on: state.showFiles }" :title="`Files (${mod}E)`" :aria-pressed="state.showFiles" @click="state.showFiles = !state.showFiles"><Icon name="files" /><span class="label">Files</span></button>
    </header>

    <div class="work">
      <AgentList :class="{ behind: inFront && settings.files === 'over' }" :style="{ width: size.agents + 'px' }" />
      <div class="grip v" @pointerdown="drag($event, 'agents')" />
      <div class="right">
        <div class="top">
          <div ref="desk" class="desk" :class="{ split: editing && settings.files === 'split' }">
            <Conversation class="grow" :class="{ behind: inFront }" />
            <template v-if="editing">
              <div v-if="settings.files === 'beside'" class="grip v" @pointerdown="drag($event, 'editor')" />
              <div v-else-if="settings.files === 'split'" class="grip h" @pointerdown="drag($event, 'split')" />
              <EditorPane v-show="!sharing || inFront" :style="place" />
            </template>
          </div>
          <template v-if="state.showFiles">
            <div class="grip v" @pointerdown="drag($event, 'files')" />
            <FilesPanel :style="{ width: size.files + 'px', flex: 'none' }" />
          </template>
        </div>
        <div v-show="state.showTerminal" class="grip h" @pointerdown="drag($event, 'shell')" />
        <Shells v-show="state.showTerminal" :style="{ height: size.shell + 'px', flex: 'none' }" />
      </div>
    </div>

    <Palette v-if="state.overlay === 'commands' || state.overlay === 'files'" />
    <TuneUp v-if="state.overlay === 'tune'" />
    <Settings v-if="state.overlay === 'settings'" />
    <Extensions v-if="state.overlay === 'extensions'" />
    <Help v-if="state.overlay === 'help'" />
    <Modal v-if="state.overlay === 'speech'" title="What is said in your videos" @close="state.overlay === 'speech' && (state.overlay = null)"><SpeechPicker /></Modal>
    <Setup v-if="state.overlay === 'setup'" />
    <OpenFolder v-if="state.opening" />
    <RunPanel />
    <PathMenu />
    <div v-if="state.toast" ref="toastEl" popover="manual" class="toast" role="status">
      <span>{{ state.toast.text }}</span><button v-if="state.toast.action" class="btn" @click="act">{{ state.toast.action.label }}</button>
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
@media (max-width: 1240px) { .label { display: none; } }
.work { flex: 1; min-height: 0; display: flex; }
.work > nav { flex: none; }
.right { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.top { flex: 1; min-height: 0; display: flex; }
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
.toast { position: fixed; inset: auto auto 22px 50%; margin: 0; transform: translateX(-50%); display: flex; align-items: center; gap: 14px; max-width: min(620px, 90vw); padding: 10px 14px; border-radius: 10px; background: var(--control); border: 1px solid var(--line); color: var(--strong); box-shadow: 0 10px 34px #0006; z-index: 20; }
</style>
