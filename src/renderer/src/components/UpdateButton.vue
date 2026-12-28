<script setup lang="ts">
import { nextStep, update } from '../updates'
</script>

<template>
  <button v-if="nextStep" class="btn update" :class="{ busy: !nextStep.run }" :title="nextStep.about || undefined" :aria-disabled="!nextStep.run" :style="{ '--done': `${update.phase === 'loading' ? update.percent : 0}%` }" @click="nextStep.run?.()">{{ nextStep.label }}</button>
</template>

<style scoped>
.update, .update.busy:hover { background: linear-gradient(to right, color-mix(in srgb, var(--accent) 45%, transparent) var(--done), color-mix(in srgb, var(--accent) 20%, transparent) var(--done)); color: var(--strong); font-variant-numeric: tabular-nums; }
.update:hover:not(.busy) { background: color-mix(in srgb, var(--accent) 34%, transparent); }
.busy { cursor: default; }
</style>
