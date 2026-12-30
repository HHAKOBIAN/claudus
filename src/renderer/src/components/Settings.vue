<script setup lang="ts">
import { CODE_SIZES, OPEN_IN, type OpenIn } from '../../../shared/settings'
import { computed } from 'vue'
import { byValue, LEVELS, levelName } from '../../../shared/models'
import { models } from '../models'
import { change, resizeCode, settings } from '../settings'
import { state } from '../store'
import { checkUpdates, nextStep, releases, update } from '../updates'
import { now } from '../account'
import { REMOTE } from '../words'
import BrowserPicker from './BrowserPicker.vue'
import Modal from './Modal.vue'
import PlacePicker from './PlacePicker.vue'
import SpeechPicker from './SpeechPicker.vue'
import ThemePicker from './ThemePicker.vue'
import ViewOptions from './ViewOptions.vue'

const model = computed(() => byValue(models.value, settings.model))
const usual = computed(() => byValue(models.value, '')?.name)
const levels = computed(() => model.value?.efforts ?? LEVELS)
const value = (e: Event): string => (e.target as HTMLSelectElement).value
const on = (e: Event): boolean => (e.target as HTMLInputElement).checked
const sendKey = window.api.platform === 'darwin' ? '⌘↩' : 'Ctrl+Enter'
const minutes = computed(() => Math.floor((now.value - update.at) / 60000))
const checked = computed(() => (!update.at ? '' : minutes.value < 1 ? 'Checked just now.' : minutes.value < 60 ? `Checked ${minutes.value} min ago.` : `Checked ${Math.floor(minutes.value / 60)} h ago.`))
const news = computed(() =>
  !update.able ? 'This copy cannot update itself. Newer versions are on the download page.'
  : update.error || (update.version ? `Claudus ${update.version} is available.` : update.phase === 'checking' ? 'Asking GitHub…' : update.at ? `This is the newest version. ${checked.value}` : 'Not checked yet.'))
const MODES = { '': 'Default', manual: 'Manual', acceptEdits: 'Accept edits', plan: 'Plan first', auto: 'Auto' }
</script>

<template>
  <Modal title="Settings" :width="560" @close="state.overlay === 'settings' && (state.overlay = null)">
    <template #default="{ close }">
      <h3 class="first">Theme</h3>
      <ThemePicker />
      <p class="dim more">More themes come with <button class="link" @click="close(), state.overlay = 'extensions'">extensions</button>.</p>

      <h3 class="part">Where files open</h3>
      <PlacePicker class="after" />

      <h3 class="part">Browser for links</h3>
      <BrowserPicker class="after" />

      <div class="field">
        <div><strong>Text size</strong><p class="dim">For conversations, code and terminals. {{ settings.codeSize }} px.</p></div>
        <div class="step"><button class="btn" aria-label="Smaller text" :disabled="settings.codeSize <= CODE_SIZES.min" @click="resizeCode(-1)">A−</button><button class="btn" aria-label="Larger text" :disabled="settings.codeSize >= CODE_SIZES.max" @click="resizeCode(1)">A+</button></div>
      </div>
      <label class="field">
        <span><strong>Enter sends</strong><span class="dim block">When off, Enter makes a new line and {{ sendKey }} sends.</span></span>
        <input type="checkbox" class="switch" role="switch" :checked="settings.enterSends" @change="change({ enterSends: on($event) })" />
      </label>
      <label class="field">
        <span><strong>Notify me</strong><span class="dim block">Show a notification when an agent needs an answer and its window is in the background.</span></span>
        <input type="checkbox" class="switch" role="switch" :checked="settings.notify" @change="change({ notify: on($event) })" />
      </label>

      <h3 class="part">Projects and windows</h3>
      <label class="field">
        <span><strong>Open a folder</strong><span class="dim block">When this window has a project already. Each project can have a window of its own, and Claudus opens them all again at the next start.</span></span>
        <select :value="settings.openIn" @change="change({ openIn: value($event) as OpenIn })"><option v-for="(name, k) in OPEN_IN" :key="k" :value="k">{{ name }}</option></select>
      </label>
      <label class="field">
        <span><strong>Only agents of the open project</strong><span class="dim block">Leaves the agents of other projects out of the list. Each window can switch at the top of its list.</span></span>
        <input type="checkbox" class="switch" role="switch" :checked="settings.only" @change="change({ only: on($event) }), state.only = on($event)" />
      </label>

      <h3 class="part">What the chat shows</h3>
      <ViewOptions about />

      <h3 class="part">Videos for Claude</h3>
      <SpeechPicker />

      <h3 class="part">New chats start with</h3>
      <div class="three">
        <label>Model<select :value="settings.model" @change="change({ model: value($event) })"><option value="">Default{{ usual && ` (${usual})` }}</option><option v-if="settings.model && !models.list.some((m) => m.value === settings.model)" :value="settings.model">{{ settings.model }}</option><option v-for="m in models.list.filter((x) => !x.older)" :key="m.value" :value="m.value">{{ m.name }}</option><optgroup v-if="models.list.some((m) => m.older)" label="Earlier versions"><option v-for="m in models.list.filter((x) => x.older)" :key="m.value" :value="m.value">{{ m.name }}</option></optgroup></select></label>
        <label>Effort<select :value="levels.includes(settings.effort) ? settings.effort : ''" @change="change({ effort: value($event) })"><option value="">Default</option><option v-for="l in levels" :key="l" :value="l">{{ levelName(l) }}</option></select></label>
        <label>Permissions<select :value="settings.permissionMode" @change="change({ permissionMode: value($event) })"><option v-for="(name, m) in MODES" :key="m" :value="m">{{ name }}</option></select></label>
      </div>
      <p class="dim small">Default is what your Claude Code is set to.</p>
      <label class="field">
        <span><strong>Questions with answers to choose from</strong><span class="dim block">New chats tell Claude to ask this way, and to mark the answer it recommends. You can always write your own.</span></span>
        <input type="checkbox" class="switch" role="switch" :checked="settings.choices" @change="change({ choices: on($event) })" />
      </label>
      <label class="field">
        <span><strong>Offer subagents for big tasks</strong><span class="dim block">When parts of a task can be done at the same time, Claude asks whether subagents should do them. That is faster and uses more of your plan. You decide each time.</span></span>
        <input type="checkbox" class="switch" role="switch" :checked="settings.subagents" @change="change({ subagents: on($event) })" />
      </label>
      <label class="field">
        <span><strong>Remote control</strong><span class="dim block">{{ REMOTE }}</span></span>
        <input type="checkbox" class="switch" role="switch" :checked="settings.remote" @change="change({ remote: on($event) })" />
      </label>

      <h3 class="part">Updates</h3>
      <div class="field">
        <div><strong>Claudus {{ update.current }}</strong><p class="dim" role="status">{{ news }} <button v-if="update.version || update.error || !update.able" class="link" @click="releases">{{ update.version && !update.error ? 'What is new' : 'Download page' }}</button></p></div>
        <button v-if="nextStep" class="btn primary" :disabled="!nextStep.run" @click="nextStep.run?.()">{{ nextStep.label }}</button>
        <button v-else-if="update.able" class="btn" :disabled="update.phase === 'checking'" @click="checkUpdates">Check now</button>
      </div>
      <label class="field">
        <span><strong>Look for updates</strong><span class="dim block">Asks GitHub for a newer version at the start and every six hours. Nothing is downloaded or installed until you click.</span></span>
        <input type="checkbox" class="switch" role="switch" :checked="settings.updates" @change="change({ updates: on($event) })" />
      </label>
      <div class="field">
        <div><strong>Setup guide</strong><p class="dim">Goes through Claude Code, your sign-in, the look, tools and a check of your setup, step by step.</p></div>
        <button class="btn" @click="close(), state.overlay = 'setup'">Open the guide</button>
      </div>
    </template>
  </Modal>
</template>

<style scoped>
h3, strong { font-weight: 600; color: var(--strong); }
.first { margin-bottom: 8px; }
.after { margin-bottom: 14px; }
.part { margin: 20px 0 10px; font-size: 14px; }
.three { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.three label { display: grid; gap: 5px; color: var(--dim); }
.three select { height: 32px; color: var(--text); }
.small { margin: 6px 0 10px; font-size: 12px; }
.more { margin: 8px 0 14px; }
.link { color: var(--accent); }
.field { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 12px 0; border-top: 1px solid var(--line); }
.block { display: block; }
.field select { flex: none; width: auto; height: 32px; }
.step { display: flex; gap: 4px; }
</style>

<style>
.switch { appearance: none; flex: none; position: relative; width: 34px; height: 20px; margin: 0; border-radius: 10px; background: var(--control-hover); }
.switch::after { content: ''; position: absolute; left: 3px; top: 3px; width: 14px; height: 14px; border-radius: 50%; background: var(--dim); transition: translate .12s; }
.switch:checked { background: var(--accent); }
.switch:checked::after { translate: 14px 0; background: var(--on-accent); }
.switch:focus-visible { outline-offset: 2px; }
</style>
