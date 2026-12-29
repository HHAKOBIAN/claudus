<script setup lang="ts">
import { ref } from 'vue'
import { change, settings } from '../settings'
import { folderName, openFolder, project, state } from '../store'
import { mixed, openWindow } from '../windows'
import Icon from './Icon.vue'
import Modal from './Modal.vue'

/** Asks where a folder opens, and whose agents its window lists. Only what there is a choice for. */
const path = state.opening
const before = project.value
const others = mixed(path)
const another = ref(!!before)
const only = ref(before ? state.only : settings.only)
const always = ref(false)
const modal = ref<InstanceType<typeof Modal>>()

function open(): void {
  if (always.value) void change({ openIn: another.value ? 'new' : 'here', only: only.value })
  modal.value?.close()
  if (another.value) return openWindow(path, '', only.value)
  openFolder(path)
  state.only = only.value
}
</script>

<template>
  <Modal ref="modal" :title="`Open ${folderName(path)}`" :width="500" @close="state.opening = ''">
    <form @submit.prevent="open">
      <fieldset v-if="before">
        <legend>Where</legend>
        <label><input v-model="another" type="radio" name="where" :value="true" :autofocus="another" /><Icon name="window" /><span><strong>New window</strong><span class="dim">{{ folderName(before) }} stays open in this one.</span></span></label>
        <label><input v-model="another" type="radio" name="where" :value="false" /><Icon name="files" /><span><strong>This window</strong><span class="dim">Instead of {{ folderName(before) }}. Its agents keep working.</span></span></label>
      </fieldset>
      <fieldset v-if="others">
        <legend>Agents in the list</legend>
        <label><input v-model="only" type="radio" name="only" :value="false" /><Icon name="layout" /><span><strong>All projects</strong><span class="dim">Those of {{ folderName(path) }} first, the others under them.</span></span></label>
        <label><input v-model="only" type="radio" name="only" :value="true" /><Icon name="eye" /><span><strong>Only this project</strong><span class="dim">Its agents and subagents, and nothing else. You can switch at the top of the list.</span></span></label>
      </fieldset>
      <footer>
        <label v-if="before" class="always"><input v-model="always" type="checkbox" />Always open folders this way</label>
        <button type="button" class="btn" @click="modal?.close()">Cancel</button>
        <button type="submit" class="btn primary">Open</button>
      </footer>
    </form>
  </Modal>
</template>

<style scoped>
form { display: grid; gap: 16px; }
fieldset { display: grid; gap: 6px; margin: 0; padding: 0; border: 0; min-width: 0; }
legend { padding: 0 0 7px; font-weight: 600; color: var(--strong); }
fieldset label { display: grid; grid-template-columns: 16px 1fr; align-items: start; gap: 11px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px; }
fieldset label:hover { background: var(--hover); }
fieldset label:has(:checked) { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
fieldset label:has(:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
/* The frame says which one is chosen. */
fieldset input { position: absolute; opacity: 0; pointer-events: none; }
fieldset svg { margin-top: 1px; color: var(--dim); }
fieldset label > span { display: grid; }
strong { font-weight: 600; color: var(--strong); }
footer { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
.always { display: flex; align-items: center; gap: 8px; margin-right: auto; color: var(--dim); }
</style>
