<script setup lang="ts">
import { DARK, LIGHT } from '../../../shared/theme'
import { change, settings, themeChoices } from '../settings'
</script>

<template>
  <div class="themes" role="radiogroup" aria-label="Theme">
    <button role="radio" :aria-checked="settings.theme === 'system'" @click="change({ theme: 'system' })">
      <span class="swatch half" :style="{ '--a': DARK.colors.panel, '--b': LIGHT.colors.panel }" /><span>Same as the system</span>
    </button>
    <button v-for="t in themeChoices" :key="t.key" role="radio" :aria-checked="settings.theme === t.key" :title="t.from && `From ${t.from}`" @click="change({ theme: t.key })">
      <span class="swatch" :style="{ background: t.theme.colors.panel }"><i v-for="c in ['strong', 'accent', 'green', 'magenta'] as const" :key="c" :style="{ background: t.theme.colors[c] }" /></span><span class="ellipsis">{{ t.theme.name }}</span>
    </button>
  </div>
</template>

<style scoped>
.themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 8px; }
.themes button { display: grid; gap: 6px; padding: 6px 6px 8px; border: 1px solid var(--line); border-radius: 9px; font-size: 12px; text-align: center; }
.themes button:hover { background: var(--hover); }
.themes [aria-checked='true'] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); color: var(--strong); }
.swatch { display: flex; align-items: center; justify-content: center; gap: 5px; height: 40px; border-radius: 5px; border: 1px solid var(--line); }
.swatch i { width: 9px; height: 9px; border-radius: 50%; }
.half { background: linear-gradient(110deg, var(--a) 50%, var(--b) 50%); }
</style>
