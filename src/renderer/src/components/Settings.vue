<script setup lang="ts">
import { CODE_SIZES } from '../../../shared/settings'
import { computed } from 'vue'
import { byValue, LEVELS, levelName } from '../../../shared/models'
import { DARK, LIGHT } from '../../../shared/theme'
import { models } from '../models'
import { change, resizeCode, settings, themeChoices } from '../settings'
import { state } from '../store'
import { checkUpdates, nextStep, releases, update } from '../updates'
import { now } from '../account'
import { REMOTE } from '../words'
import Modal from './Modal.vue'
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
      <h3 id="theme">Theme</h3>
      <div class="themes" role="radiogroup" aria-labelledby="theme">
        <button role="radio" :aria-checked="settings.theme === 'system'" @click="change({ theme: 'system' })">
          <span class="swatch half" :style="{ '--a': DARK.colors.panel, '--b': LIGHT.colors.panel }" /><span>Same as the system</span>
        </button>
        <button v-for="t in themeChoices" :key="t.key" role="radio" :aria-checked="settings.theme === t.key" :title="t.from && `From ${t.from}`" @click="change({ theme: t.key })">
          <span class="swatch" :style="{ background: t.theme.colors.panel }"><i v-for="c in ['strong', 'accent', 'green', 'magenta'] as const" :key="c" :style="{ background: t.theme.colors[c] }" /></span><span class="ellipsis">{{ t.theme.name }}</span>
        </button>
      </div>
      <p class="dim more">More themes come with <button class="link" @click="close(), state.overlay = 'extensions'">extensions</button>.</p>

      <div class="field">
        <div><strong>Text size</strong><p class="dim">For conversations, code and terminals. {{ settings.codeSize }} px.</p></div>
        <div class="step"><button class="btn" aria-label="Smaller text" :disabled="settings.codeSize <= CODE_SIZES.min" @click="resizeCode(-1)">A−</button><button class="btn" aria-label="Larger text" :disabled="settings.codeSize >= CODE_SIZES.max" @click="resizeCode(1)">A+</button></div>
      </div>
      <label class="field">
        <span><strong>Enter sends</strong><span class="dim block">When off, Enter makes a new line and {{ sendKey }} sends.</span></span>
        <input type="checkbox" class="switch" role="switch" :checked="settings.enterSends" @change="change({ enterSends: on($event) })" />
      </label>
      <label class="field">
        <span><strong>Notify me</strong><span class="dim block">Show a notification when an agent needs an answer and Claudus is in the background.</span></span>
        <input type="checkbox" class="switch" role="switch" :checked="settings.notify" @change="change({ notify: on($event) })" />
      </label>

      <h3 class="part">What the chat shows</h3>
      <ViewOptions about />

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
    </template>
  </Modal>
</template>

<style scoped>
h3, strong { font-weight: 600; color: var(--strong); }
.themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 8px; margin-top: 8px; }
.themes button { display: grid; gap: 6px; padding: 6px 6px 8px; border: 1px solid var(--line); border-radius: 9px; font-size: 12px; text-align: center; }
.themes button:hover { background: var(--hover); }
.themes [aria-checked='true'] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); color: var(--strong); }
.swatch { display: flex; align-items: center; justify-content: center; gap: 5px; height: 40px; border-radius: 5px; border: 1px solid var(--line); }
.swatch i { width: 9px; height: 9px; border-radius: 50%; }
.half { background: linear-gradient(110deg, var(--a) 50%, var(--b) 50%); }
.part { margin: 20px 0 10px; font-size: 14px; }
.three { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.three label { display: grid; gap: 5px; color: var(--dim); }
.three select { height: 32px; color: var(--text); }
.small { margin: 6px 0 10px; font-size: 12px; }
.more { margin: 8px 0 14px; }
.link { color: var(--accent); }
.field { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 12px 0; border-top: 1px solid var(--line); }
.block { display: block; }
.step { display: flex; gap: 4px; }
</style>

<style>
.switch { appearance: none; flex: none; position: relative; width: 34px; height: 20px; margin: 0; border-radius: 10px; background: var(--control-hover); }
.switch::after { content: ''; position: absolute; left: 3px; top: 3px; width: 14px; height: 14px; border-radius: 50%; background: var(--dim); transition: translate .12s; }
.switch:checked { background: var(--accent); }
.switch:checked::after { translate: 14px 0; background: var(--on-accent); }
.switch:focus-visible { outline-offset: 2px; }
</style>
