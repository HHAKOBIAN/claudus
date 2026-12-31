<script setup lang="ts">
const paths = {
  plus: 'M8 3v10M3 8h10',
  minus: 'M3 8h10',
  pencil: 'M3 13l.6-2.7 7-7 2.1 2.1-7 7zM9.3 4.6l2.1 2.1',
  close: 'M4 4l8 8M12 4l-8 8',
  stop: 'M4.5 4.5h7v7h-7z',
  play: 'M5 3.5v9l7.5-4.5z',
  send: 'M8 13V3.5M4 7.5l4-4 4 4',
  terminal: 'M3 4.5l3.5 3.5L3 11.5M8 12h5',
  files: 'M2.5 4.5h4l1.5 1.5h5.5v7h-11z',
  file: 'M4 2.5h5l3 3v8H4zM9 2.5v3h3',
  image: 'M2.5 3.5h11v9h-11zM2.5 11l3-3 2.5 2.5 2-2 3.5 3.5M10.5 6.5h.01',
  video: 'M2.5 4.5h7.5v7H2.5zM10 7.3l3.5-2v5.4l-3.5-2',
  sound: 'M6.5 4a1.5 1.5 0 013 0v3.5a1.5 1.5 0 01-3 0zM4.5 7.5a3.5 3.5 0 007 0M8 11v2.5',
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
  bars: 'M3.5 13V9M8 13V3M12.5 13V6.5',
  help: 'M8 13.5a5.5 5.5 0 100-11 5.5 5.5 0 000 11zM6.4 6.4a1.6 1.6 0 113 .8c-.5.6-1.4.8-1.4 1.7M8 11h.01',
  user: 'M8 8a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM3.5 13.5c.4-2.4 2.2-3.7 4.5-3.7s4.1 1.3 4.5 3.7',
  remote: 'M5 2.5h6v11H5zM7.5 11.5h1',
  globe: 'M8 13.5a5.5 5.5 0 100-11 5.5 5.5 0 000 11zM2.5 8h11M8 2.5c1.6 1.6 2.3 3.4 2.3 5.5S9.6 11.9 8 13.5C6.4 11.9 5.7 10.1 5.7 8S6.4 4.1 8 2.5z',
  back: 'M12.5 8h-9M7 4.5L3.5 8 7 11.5',
  forward: 'M3.5 8h9M9 4.5l3.5 3.5L9 11.5',
  out: 'M6.5 4H4v8h8V9.5M8.5 7.5l4-4M9.5 3.5h3v3',
  eye: 'M1.8 8S4 3.8 8 3.8 14.2 8 14.2 8 12 12.2 8 12.2 1.8 8 1.8 8zM8 9.8a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6z',
  more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
  spark: 'M8 2.5l1.3 4.2L13.5 8l-4.2 1.3L8 13.5 6.7 9.3 2.5 8l4.2-1.3z',
  undo: 'M5.5 3.5L3 6l2.5 2.5M3 6h6.5a3.5 3.5 0 010 7H6',
  code: 'M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5',
  format: 'M3 4h10M3 8h6.5M3 12h8.5',
  layout: 'M2.5 3.5h11v9h-11zM6 3.5v9M6 8h7.5',
  window: 'M6 6h7.5v7.5H6zM3.5 10.5h-1v-8h8v1M6 8.5h7.5',
  keyboard: 'M1.8 4.5h12.4v7H1.8zM4 7h.01M6.7 7h.01M9.3 7h.01M12 7h.01M5 9.3h6',
  save: 'M8 2.5v7.5M5 7.2l3 3 3-3M3 11v2.5h10V11',
  copy: 'M5.5 5.5h7v7h-7zM3.5 10.5v-7h7',
  warn: 'M8 3l5.5 10h-11zM8 7v3M8 11.8h.01'
}
export type IconName = keyof typeof paths
defineProps<{ name: IconName }>()
</script>
<template>
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="paths[name]" /></svg>
</template>
