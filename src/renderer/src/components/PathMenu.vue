<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { opensHere } from '../../../shared/paths'
import { chosen, openHere, savePath, showPath } from '../paths'
import { copy } from '../snippets'
import { inBrowser } from '../settings'
import { here } from '../web'
import { openWindow } from '../windows'
import { FILE_MANAGER } from '../words'
import Icon from './Icon.vue'

/** Opens next to a path: copy it, show it in Finder, open it here, or save a copy of it somewhere else. The same for a link. */
const panel = ref<HTMLElement>()
watch(chosen, async (now) => {
  if (!now) return panel.value?.hidePopover()
  await nextTick()
  panel.value?.showPopover()
})
const close = (): void => { chosen.value = null }
async function toggled(e: Event): Promise<void> {
  removeEventListener('blur', close)
  if ((e as ToggleEvent).newState !== 'open') return close()
  addEventListener('blur', close)
  await nextTick()
  const at = chosen.value?.at
  const p = panel.value
  if (!at || !p) return
  const top = at.bottom + 5 + p.offsetHeight < innerHeight - 8 ? at.bottom + 5 : Math.max(8, at.top - p.offsetHeight - 5)
  Object.assign(p.style, { left: `${Math.max(8, Math.min(at.left, innerWidth - p.offsetWidth - 8))}px`, top: `${top}px` })
  p.querySelector<HTMLElement>('.entry')?.focus()
}
function key(e: KeyboardEvent): void {
  const all = [...(panel.value?.querySelectorAll<HTMLElement>('.entry') ?? [])]
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
  if (!step) return
  e.preventDefault()
  all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus()
}
</script>

<template>
  <div ref="panel" popover class="menu path-menu" role="group" :aria-label="chosen?.link ? 'This link' : 'This path'" @toggle="toggled" @keydown="key">
    <template v-if="chosen?.link">
      <p class="mono dim">{{ chosen.link }}</p>
      <button class="entry" @click="here(chosen.link), close()"><Icon name="globe" /><strong>Open in a tab here</strong></button>
      <button class="entry" @click="inBrowser(chosen.link), close()"><Icon name="out" /><strong>Open in your browser</strong></button>
      <button class="entry" @click="copy(chosen.link), close()"><Icon name="copy" /><strong>Copy link</strong></button>
    </template>
    <template v-else-if="chosen?.file">
      <p class="mono dim">{{ chosen.file.path }}</p>
      <button v-if="chosen.own" class="entry" @click="openWindow(chosen.own.cwd, chosen.own.agent), close()"><Icon name="window" /><strong>Open in a new window</strong></button>
      <button class="entry" @click="copy(chosen.file.path), close()"><Icon name="copy" /><strong>Copy path</strong></button>
      <button class="entry" @click="showPath(chosen.file.path), close()"><Icon name="files" /><strong>{{ chosen.file.dir ? 'Open' : 'Show' }} in {{ FILE_MANAGER }}</strong></button>
      <button v-if="opensHere(chosen.file)" class="entry" @click="openHere(chosen.file), close()"><Icon name="file" /><strong>Open here</strong></button>
      <button v-if="!chosen.file.dir" class="entry" @click="savePath(chosen.file.path), close()"><Icon name="save" /><strong>Save a copy…</strong></button>
    </template>
  </div>
</template>

<style scoped>
.menu.path-menu { min-width: 230px; max-width: 420px; }
.menu.path-menu p { max-height: 90px; padding-bottom: 7px; overflow-y: auto; font-size: 11.5px; overflow-wrap: anywhere; user-select: text; }
</style>
