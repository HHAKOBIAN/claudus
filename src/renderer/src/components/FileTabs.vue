<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { PLACES } from '../../../shared/settings'
import { bucketOf, displayName } from '../../../shared/sessions'
import { isFull } from '../../../shared/paths'
import { activate, closeDoc, nameOf as name, seen, sharing, tabs, type Doc } from '../docs'
import { tip } from '../keys'
import { pathMenu } from '../paths'
import { change, settings } from '../settings'
import { groupIn, selected, state } from '../store'
import Icon from './Icon.vue'
import Menu from './Menu.vue'

/** The open files, and the chat with them when they share its window. */
const menuOf = (e: Event, d: Doc): void => { if (!d.page) void pathMenu(e, isFull(d.path) ? d.path : `./${d.path}`) }
const group = computed(() => (selected.value ? groupIn(selected.value) : null))
/** Behind a file, nobody would see the question. */
const asks = computed(() => !!selected.value && bucketOf(selected.value) === 'needs' && !!seen.value)
const bar = ref<HTMLElement>()
watch(seen, () => void nextTick(() => bar.value?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })), { immediate: true })
</script>

<template>
  <header class="strip">
    <div ref="bar" class="tabs">
      <button v-if="sharing" class="tab chat" :class="{ on: !seen }" :aria-current="!seen" :title="selected ? displayName(selected) : 'New chat'" @click="state.front = 'chat'"><span v-if="group" class="dot" :class="group" /><Icon v-else name="mention" /><span :class="{ asks }">{{ asks ? 'Claude asks you' : 'Chat' }}</span></button>
      <div v-for="d in tabs" :key="d.key" class="tab" :class="{ on: d === seen }" @mousedown.middle.prevent="closeDoc(d)">
        <button :title="d.path" :aria-current="d === seen" @click="activate(d)" @contextmenu="menuOf($event, d)">{{ name(d) }}</button>
        <button class="icon-btn x" :class="{ dirty: d.dirty }" :title="tip('Close', 'close-file')" :aria-label="`Close ${name(d)}`" @click="closeDoc(d)"><Icon name="close" /></button>
      </div>
    </div>
    <Menu label="Where files open" :hint="tip('Where files open', 'place')" opens="place">
      <template #button><span class="icon-btn"><Icon name="layout" /></span></template>
      <template #default="{ close }"><button v-for="p in PLACES" :key="p.key" class="entry" @click="close(), change({ files: p.key })"><Icon v-if="settings.files === p.key" name="check" /><span v-else class="none" /><strong>{{ p.name }}</strong><small>{{ p.about }}</small></button></template>
    </Menu>
  </header>
</template>

<style scoped>
.strip { display: flex; align-items: center; gap: 2px; flex: none; padding: 6px 6px 4px; }
.tabs { display: flex; gap: 2px; flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.tab { display: flex; align-items: center; height: 28px; border-radius: 7px; padding-left: 10px; color: var(--dim); white-space: nowrap; flex: none; }
.tab:hover { background: var(--hover); }
.tab.on { background: var(--raised); color: var(--strong); }
.chat { gap: 7px; padding: 0 12px 0 10px; }
.asks { color: var(--needs); }
.x { width: 24px; height: 24px; opacity: 0; }
.tab:hover .x, .tab.on .x, .x:focus-visible { opacity: 1; }
.x.dirty { opacity: 1; color: var(--needs); }
</style>
