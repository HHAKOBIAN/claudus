<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ label: string; used: number; wide?: boolean }>()
const percent = computed(() => Math.min(100, Math.max(0, Math.round(props.used))))
const tone = computed(() => (percent.value >= 90 ? 'high' : percent.value >= 75 ? 'mid' : ''))
</script>

<template>
  <span class="meter" :class="[tone, { wide }]" role="meter" :aria-label="label" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100">
    <span class="l">{{ label }}</span><span class="track"><i :style="{ width: percent + '%' }" /></span><span class="v">{{ percent }}%</span>
  </span>
</template>

<style scoped>
.meter { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; white-space: nowrap; color: var(--dim); font-variant-numeric: tabular-nums; }
.track { width: 34px; height: 4px; border-radius: 2px; background: var(--control-hover); overflow: hidden; }
i { display: block; height: 100%; border-radius: 2px; background: var(--accent); }
.v { color: var(--text); }
.mid i { background: var(--needs); } .mid .v { color: var(--needs); }
.high i { background: var(--red); } .high .v { color: var(--red); }
.wide { display: grid; grid-template-columns: 1fr auto; width: 100%; gap: 4px 8px; font-size: 13px; }
.wide .track { width: 100%; grid-row: 2; grid-column: 1 / 3; }
.wide .l { color: var(--text); }
</style>
