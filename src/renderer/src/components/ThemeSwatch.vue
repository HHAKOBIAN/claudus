<script setup lang="ts">
import { computed } from 'vue'
import { codeColors, type Theme } from '../../../shared/theme'

/** A tiny window with a few lines of code in it. */
const props = defineProps<{ theme: Theme }>()
const c = computed(() => props.theme.colors)
const lines = computed(() => {
  const k = codeColors(props.theme)
  return [[[11, k.keyword], [17, k.type]], [[0, ''], [9, k.keyword], [7, c.value.text], [15, k.string]], [[0, ''], [20, k.comment]], [[8, k.keyword], [6, k.number], [12, c.value.text]]] as [number, string][][]
})
</script>

<template>
  <span class="swatch" :style="{ background: c.window }">
    <span class="side" :style="{ background: c.panel }"><i :style="{ background: c.accent }" /><i :style="{ background: c.selected }" /><i :style="{ background: c.dim }" /></span>
    <span class="code" :style="{ background: c.panel }"><span v-for="(l, i) in lines" :key="i"><i v-for="([w, color], n) in l" :key="n" :style="{ width: `${w || 5}px`, background: color || 'transparent' }" /></span></span>
  </span>
</template>

<style scoped>
.swatch { display: flex; gap: 3px; height: 44px; padding: 3px; border-radius: 5px; box-shadow: 0 0 0 1px var(--line); overflow: hidden; }
.side, .code { display: flex; flex-direction: column; border-radius: 3px; }
.side { gap: 4px; width: 20px; flex: none; padding: 5px 4px; }
.side i { height: 4px; border-radius: 2px; }
.side i:last-child { width: 8px; opacity: 0.7; }
.code { flex: 1; min-width: 0; justify-content: center; gap: 4px; padding: 0 6px; }
.code span { display: flex; gap: 3px; }
.code i { height: 3px; border-radius: 2px; }
</style>
