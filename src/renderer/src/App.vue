<script setup lang="ts">
import { computed, defineAsyncComponent, reactive, ref, watch } from 'vue'
import { startAccount } from './account'
import AccountMenu from './components/AccountMenu.vue'
import AgentList from './components/AgentList.vue'
import Conversation from './components/Conversation.vue'
import Extensions from './components/Extensions.vue'
import FilesPanel from './components/FilesPanel.vue'
import Help from './components/Help.vue'
import Icon from './components/Icon.vue'
import Palette from './components/Palette.vue'
import RunButton from './components/RunButton.vue'
import Settings from './components/Settings.vue'
import Shells from './components/Shells.vue'
import TuneUp from './components/TuneUp.vue'
import UpdateButton from './components/UpdateButton.vue'
import { active, closeDoc, save, tabs } from './docs'
import { newChat } from './chat'
import { openBranches, openCommit, perform, push } from './git'
import { mention } from './mention'
import { act as runTask, stopUsual } from './run'
import { checkRepo, needsYou, nextWaiting, pickFolder, state, toast, toggleTerminal, type Overlay } from './store'
import { checkUpdates, startUpdates } from './updates'

startAccount()
startUpdates()

const EditorPane = defineAsyncComponent(() => import('./components/EditorPane.vue'))
const mac = window.api.platform === 'darwin'
const mod = mac ? '⌘' : 'Ctrl+Shift+'

const size = reactive({ agents: 250, editor: 0.42, files: 260, shell: 240 })
try {
  Object.assign(size, JSON.parse(localStorage.getItem('sizes') ?? '{}'))
} catch { /* Start with the default sizes. */ }
const middle = ref<HTMLElement>()
const editing = computed(() => tabs.value.length > 0)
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
    else size.editor = clamp(start.v - dx / (middle.value?.offsetWidth ?? 1000), 0.25, 0.75)
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('lostpointercapture', () => {
    el.removeEventListener('pointermove', move)
    localStorage.setItem('sizes', JSON.stringify(size))
  }, { once: true })
}

/** This window can hold something typed, so another one doesn't replace it. */
const show = (o: Overlay): void => { if (state.overlay !== 'extensions') state.overlay = o }
const inRepo = (fn: () => unknown): void => void (state.repo.isRepo ? fn() : toast('Open a folder with a git repository first.'))

window.api.onMenu((action) => {
  switch (action) {
    case 'new-chat': return void (state.overlay !== 'extensions' && ((state.overlay = null), newChat()))
    case 'open-folder': return void pickFolder()
    case 'go-to-file': return show('files')
    case 'commands': return show('commands')
    case 'tune-up': return show('tune')
    case 'mention': return void mention()
    case 'next': return nextWaiting()
    case 'settings': return show('settings')
    case 'extensions': return show('extensions')
    case 'help': return show('help')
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
    case 'save': return void (active.value && save(active.value))
    case 'close-file': return void (active.value && closeDoc(active.value))
  }
})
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
      <AgentList :style="{ width: size.agents + 'px' }" />
      <div class="grip v" @pointerdown="drag($event, 'agents')" />
      <div class="right">
        <div ref="middle" class="top">
          <Conversation class="grow" />
          <template v-if="editing">
            <div class="grip v" @pointerdown="drag($event, 'editor')" />
            <EditorPane :style="{ width: size.editor * 100 + '%', flex: 'none', maxWidth: `calc(100% - ${(state.showFiles ? size.files : 0) + 380}px)` }" />
          </template>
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
.grip { flex: none; touch-action: none; }
.grip.v { width: 6px; cursor: col-resize; }
.grip.h { height: 6px; cursor: row-resize; }
.toast { position: fixed; inset: auto auto 22px 50%; margin: 0; transform: translateX(-50%); display: flex; align-items: center; gap: 14px; max-width: min(620px, 90vw); padding: 10px 14px; border-radius: 10px; background: var(--control); border: 1px solid var(--line); color: var(--strong); box-shadow: 0 10px 34px #0006; z-index: 20; }
</style>
