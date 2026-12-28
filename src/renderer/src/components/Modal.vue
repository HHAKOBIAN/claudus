<script setup lang="ts">
import { onMounted, ref } from 'vue'
import Icon from './Icon.vue'

/** Closes with Esc, the button, and a click outside unless something typed would be lost. */
const props = withDefaults(defineProps<{ title: string; width?: number; keep?: boolean }>(), { width: 620, keep: false })
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
onMounted(() => dialog.value?.showModal())
const close = (): void => dialog.value?.close()
defineExpose({ close })
</script>

<template>
  <dialog ref="dialog" class="modal" autofocus tabindex="-1" :style="{ width: `min(${width}px, 92vw)` }" :aria-label="title" @close="emit('close')" @mousedown.self="!props.keep && close()">
    <div class="inner">
      <header><h2>{{ title }}</h2><slot name="head" /><button type="button" class="icon-btn" title="Close (Esc)" aria-label="Close" @click="close"><Icon name="close" /></button></header>
      <div class="content"><slot :close="close" /></div>
    </div>
  </dialog>
</template>

<style scoped>
.modal { outline: none; }
.modal[open] { display: flex; max-height: 84vh; }
.inner { display: flex; flex-direction: column; width: 100%; min-height: 0; }
header { display: flex; align-items: center; gap: 12px; padding: 12px 12px 10px 20px; flex: none; }
h2 { flex: 1; font-size: 16px; font-weight: 600; color: var(--strong); }
.content { overflow-y: auto; padding: 0 20px 20px; }
</style>
