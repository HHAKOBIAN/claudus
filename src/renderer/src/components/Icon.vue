<script setup lang="ts">
const paths = {
  plus: 'M8 3v10M3 8h10',
  close: 'M4 4l8 8M12 4l-8 8',
  stop: 'M4.5 4.5h7v7h-7z',
  send: 'M8 13V3.5M4 7.5l4-4 4 4',
  terminal: 'M3 4.5l3.5 3.5L3 11.5M8 12h5',
  files: 'M2.5 4.5h4l1.5 1.5h5.5v7h-11z',
  file: 'M4 2.5h5l3 3v8H4zM9 2.5v3h3',
  image: 'M2.5 3.5h11v9h-11zM2.5 11l3-3 2.5 2.5 2-2 3.5 3.5M10.5 6.5h.01',
  command: 'M10.5 2.5l-5 11',
  tune: 'M3 5h5M12 5h1M3 11h1M8 11h5M10 3.5v3M6 9.5v3',
  chevron: 'M6 4l4 4-4 4',
  down: 'M4.5 6.5L8 10l3.5-3.5',
  diff: 'M8 3v6M5 6h6M5 12.5h6',
  mention: 'M3 3.5h10v7H8L5 13v-2.5H3z',
  search: 'M7 11.5a4.5 4.5 0 100-9 4.5 4.5 0 000 9zM10.3 10.3l3.2 3.2',
  check: 'M3.5 8.5l3 3 6-7',
  refresh: 'M13 8a5 5 0 11-1.5-3.6M13 2.5v2.7h-2.7',
  branch: 'M5 5.5v5M5 5.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM5 13.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM11 7a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM11 7c0 2.5-6 1.5-6 3.5',
  puzzle: 'M6 3.5a1.5 1.5 0 013 0V5h3v3h-1a1.5 1.5 0 000 3h1v2.5H4V11H3a1.5 1.5 0 010-3h1V5h2z',
  settings: 'M8 10a2 2 0 100-4 2 2 0 000 4zM8 2.5v1.7M8 11.8v1.7M2.5 8h1.7M11.8 8h1.7M4.1 4.1l1.2 1.2M10.7 10.7l1.2 1.2M11.9 4.1l-1.2 1.2M5.3 10.7l-1.2 1.2',
  help: 'M8 13.5a5.5 5.5 0 100-11 5.5 5.5 0 000 11zM6.4 6.4a1.6 1.6 0 113 .8c-.5.6-1.4.8-1.4 1.7M8 11h.01',
  user: 'M8 8a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM3.5 13.5c.4-2.4 2.2-3.7 4.5-3.7s4.1 1.3 4.5 3.7',
  copy: 'M5.5 5.5h7v7h-7zM3.5 10.5v-7h7',
  warn: 'M8 3l5.5 10h-11zM8 7v3M8 11.8h.01'
}
export type IconName = keyof typeof paths
defineProps<{ name: IconName }>()
</script>
<template>
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="paths[name]" /></svg>
</template>
