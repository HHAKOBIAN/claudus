<script setup lang="ts">
import { CODE_SIZES } from '../../../shared/settings'
import { DARK, LIGHT } from '../../../shared/theme'
import { change, resizeCode, settings, themeChoices } from '../settings'
import { state } from '../store'
import Modal from './Modal.vue'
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
        <span><strong>Notify me</strong><span class="dim block">Show a notification when an agent needs an answer and Flottille is in the background.</span></span>
        <input type="checkbox" class="switch" role="switch" :checked="settings.notify" @change="change({ notify: ($event.target as HTMLInputElement).checked })" />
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
