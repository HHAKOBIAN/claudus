<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PageRef } from '../../../shared/pages'
import { opensHere, sizeText, type Found } from '../../../shared/paths'
import { openPage } from '../docs'
import { openHere, pathMenu, savePath, showPath } from '../paths'
import { FILE_MANAGER } from '../words'
import Icon from './Icon.vue'

/** Under an answer: what Claude made or found for the person, to look at it and to take it out of the folder it works in. */
const props = defineProps<{ files: Found[]; pages: PageRef[] }>()
const open = (e: Event, f: Found): void => void (opensHere(f) ? openHere(f) : pathMenu(e, f.path))
const claude = (url: string): void => void window.api.openLink(url)
const FEW = 4
const all = ref(false)
const shown = computed(() => (all.value || props.files.length <= FEW + 1 ? props.files : props.files.slice(0, FEW)))
const split = (path: string): [string, string] => {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return [path.slice(i + 1), path.slice(0, i)]
}
</script>

<template>
  <ul class="files" aria-label="Files from Claude">
    <li v-for="p in pages" :key="p.url">
      <Icon name="window" />
      <button class="name" :title="p.url" @click="openPage(p)"><strong class="ellipsis">{{ p.title }}</strong><span class="ellipsis dim">Page on claude.ai</span></button>
      <button class="btn quiet" title="Open it in your browser" @click="claude(p.url)"><Icon name="out" />claude.ai</button>
      <button class="btn" title="Open it in a tab next to the chat" @click="openPage(p)">Open</button>
    </li>
    <li v-for="f in shown" :key="f.path">
      <Icon name="file" />
      <button class="name" :title="f.path" @click="open($event, f)" @contextmenu="pathMenu($event, f.path)"><strong class="ellipsis">{{ split(f.path)[0] }}</strong><span class="ellipsis dim">{{ sizeText(f.size) }}, in {{ f.temp && !f.inside ? 'a temporary folder' : split(split(f.path)[1])[0] || split(f.path)[1] }}</span></button>
      <button class="btn quiet" :title="`Show in ${FILE_MANAGER}`" :aria-label="`Show ${split(f.path)[0]} in ${FILE_MANAGER}`" @click="showPath(f.path)"><Icon name="files" /></button>
      <button v-if="opensHere(f)" class="btn" title="Open it in a tab next to the chat" @click="openHere(f)">Open</button>
      <button class="btn" title="Choose where to put a copy of it" @click="savePath(f.path)">Save a copy…</button>
    </li>
    <li v-if="shown.length < files.length"><button class="dim more" @click="all = true">Show {{ files.length - shown.length }} more</button></li>
  </ul>
</template>

<style scoped>
.files { display: grid; gap: 1px; margin: 0; padding: 0; list-style: none; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
li { display: flex; align-items: center; gap: 8px; min-height: 42px; padding: 5px 6px 5px 11px; }
li + li { border-top: 1px solid var(--line); }
li > svg { color: var(--accent); flex: none; }
.name { display: grid; flex: 1; min-width: 0; text-align: left; }
.name strong { font-weight: 500; color: var(--strong); }
.name:hover strong { text-decoration: underline; }
.name span { font-size: 12px; }
.more { padding: 0 4px; font-size: 12px; }
.more:hover { color: var(--text); }
</style>
