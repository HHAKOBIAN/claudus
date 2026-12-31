<script setup lang="ts">
import { ref } from 'vue'
import type { ExtensionInfo, PanelDef } from '../../../shared/extensions'
import { connect, panelUrl } from '../bridge'

const props = defineProps<{ ext: ExtensionInfo; panel: PanelDef; shown: boolean }>()
const frame = ref<HTMLIFrameElement>()
connect(frame, props.ext, () => props.shown)
// Set once: a new theme is sent as a message, so the panel keeps its state.
const src = panelUrl(props.ext, props.panel.page)
</script>

<template><iframe ref="frame" class="panel" :src="src" sandbox="allow-scripts" :title="`${panel.title}, from ${ext.manifest?.name}`" /></template>

<style scoped>
.panel { display: block; width: 100%; height: 100%; border: 0; }
</style>
