<script setup lang="ts">
import { ref } from 'vue'
import type { Clip } from '../../../shared/video'
import Icon from './Icon.vue'

/** A video that went with a message, and what is said in it. */
defineProps<{ clip: Clip }>()
const open = ref(false)
</script>

<template>
  <span class="clip" :title="clip.said ? 'Claude got pictures from this video, and what is said in it' : 'Claude got pictures from this video'"><Icon name="video" />{{ clip.name }}<span class="dim">{{ clip.length }}</span><button v-if="clip.said?.text" type="button" class="more" :aria-expanded="open" @click="open = !open"><Icon name="chevron" :class="{ down: open }" />What is said</button><span v-else-if="clip.said" class="dim">and what is said</span></span>
  <span v-if="open && clip.said" class="said">{{ clip.said.text }}</span>
</template>

<style scoped>
.clip { display: flex; align-items: center; gap: 6px; }
.clip svg { flex: none; width: 14px; color: var(--dim); }
.more { display: inline-flex; align-items: center; gap: 2px; color: var(--dim); }
.more:hover { color: var(--strong); }
.more svg { width: 12px; }
.down { transform: rotate(90deg); }
.said { display: block; margin: 4px 0 6px; padding-left: 10px; border-left: 2px solid var(--line); color: var(--text); }
</style>
