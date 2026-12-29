<script setup lang="ts">
import { PLACES } from '../../../shared/settings'
import { change, settings } from '../settings'

/** big: with room for the pictures. */
defineProps<{ big?: boolean }>()
/** Small pictures of the window. In each: agents, chat and files, and where an opened file goes. */
const FILE = {
  tab: { x: 30, y: 12, w: 62, h: 55 }, split: { x: 30, y: 5, w: 62, h: 29 },
  beside: { x: 63, y: 5, w: 29, h: 62 }, over: { x: 5, y: 12, w: 87, h: 55 }
}
</script>

<template>
  <div class="places" :class="{ big }" role="radiogroup" aria-label="Where files open">
    <button v-for="p in PLACES" :key="p.key" type="button" role="radio" :aria-checked="settings.files === p.key" @click="change({ files: p.key })">
      <svg viewBox="0 0 120 72" aria-hidden="true">
        <rect v-if="p.key === 'over'" x="5" y="5" width="87" height="62" rx="3" class="side" />
        <template v-else><rect x="5" y="5" width="22" height="62" rx="3" class="side" /><rect x="30" y="5" :width="p.key === 'beside' ? 30 : 62" height="62" rx="3" class="side" /></template>
        <rect x="95" y="5" width="20" height="62" rx="3" class="side" />
        <path v-for="y in [14, 20, 26]" :key="y" :d="`M9 ${y}h13M99 ${y}h11`" class="line" />
        <path v-if="p.key === 'split'" d="M35 44h34M35 50h24" class="line" /><path v-if="p.key === 'beside'" d="M35 14h19M35 20h14" class="line" />
        <rect :x="FILE[p.key].x" :y="FILE[p.key].y" :width="FILE[p.key].w" :height="FILE[p.key].h" rx="3" class="file" />
        <template v-if="p.key === 'tab' || p.key === 'over'"><rect :x="FILE[p.key].x + 1" y="6.5" width="14" height="4" rx="1.5" class="tab" /><rect :x="FILE[p.key].x + 17" y="6.5" width="16" height="4" rx="1.5" class="tab on" /></template>
        <path :d="`M${FILE[p.key].x + 5} ${FILE[p.key].y + 8}h14m-10 6h${FILE[p.key].w > 40 ? 26 : 12}m${FILE[p.key].w > 40 ? -26 : -12} 6h9`" class="code" />
      </svg>
      <strong>{{ p.name }}</strong><small class="dim">{{ p.about }}</small>
    </button>
  </div>
</template>

<style scoped>
.places { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px; }
button { display: grid; grid-template: auto 1fr / 104px 1fr; align-items: start; column-gap: 12px; padding: 8px; border: 1px solid var(--line); border-radius: 10px; }
button:hover { background: var(--hover); }
[aria-checked='true'] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
svg { grid-row: 1 / 3; width: 104px; border-radius: 5px; background: var(--window); }
strong { font-weight: 600; color: var(--strong); padding-top: 2px; }
small { font-size: 12px; line-height: 1.4; }
.big button { grid-template: auto auto 1fr / 1fr; padding: 10px 10px 12px; }
.big svg { grid-row: 1; width: 100%; height: 132px; border-radius: 7px; }
.big strong { padding: 10px 4px 0; }
.big small { padding: 0 4px; }
.side { fill: var(--raised); }
.line { stroke: var(--faint); stroke-width: 1.5; stroke-linecap: round; opacity: .7; }
.file { fill: color-mix(in srgb, var(--raised) 65%, var(--accent)); }
.tab { fill: var(--faint); opacity: .6; } .tab.on { fill: var(--accent); opacity: 1; }
.code { fill: none; stroke: var(--strong); stroke-width: 1.5; stroke-linecap: round; opacity: .75; }
</style>
