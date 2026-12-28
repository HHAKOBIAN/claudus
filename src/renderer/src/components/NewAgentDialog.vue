<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import type { Template } from '../../../shared/extensions'
import { EFFORTS, MODELS } from '../../../shared/types'
import { running } from '../settings'
import { dispatch, pickFolder, root, selected, state } from '../store'
import Modal from './Modal.vue'

const box = ref<HTMLTextAreaElement>()
onMounted(() => box.value?.focus())
const given = state.draft
state.draft = null
/** Start from the repository, not from inside another agent's worktree. */
const home = (p: string): string => p.replace(/[\\/]\.claude[\\/]worktrees[\\/].*$/, '')
const places = computed(() => {
  const now = root.value ? [home(root.value)] : []
  return [...new Set([...now, ...state.folders, ...state.sessions.map((s) => home(s.cwd))])]
})
const at = ref(given?.root ? home(given.root) : selected.value ? home(selected.value.cwd) : (places.value[0] ?? ''))
const form = reactive({
  prompt: given?.prompt ?? '', name: given?.name ?? '', model: given?.model ?? '', effort: given?.effort ?? '', permissionMode: given?.permissionMode ?? ''
})
/** The name first, because the end of a long path is cut off. */
const label = (p: string): string => {
  const parts = p.split(/[\\/]/).filter(Boolean)
  return `${parts.at(-1) ?? p} (${p.slice(0, p.length - (parts.at(-1)?.length ?? 0) - 1) || '/'})`
}
const OWN: Pick<Template, 'title' | 'prompt' | 'permissionMode'>[] = [
  { title: 'Fix a bug', prompt: 'Fix this bug. First find out why it happens, then fix it and check that it is gone.\n\nThe bug: ', permissionMode: '' },
  { title: 'Add something', prompt: 'Add this to the project, in the style of the code that is already there: ', permissionMode: '' },
  { title: 'Write tests', prompt: 'Write tests for the parts of this project that are not tested yet and matter most. Run them.', permissionMode: '' },
  { title: 'Explain the project', prompt: 'Explain how this project works: what it does, its main parts, and where to start reading. Change nothing.', permissionMode: 'plan' }
]
const templates = computed(() => [...running.value.flatMap((e) => e.manifest.templates.map((t) => ({ ...t, from: e.manifest.name }))), ...OWN.map((t) => ({ about: '', model: '', effort: '', from: '', ...t }))])
function fill(t: Template): void {
  Object.assign(form, { prompt: t.prompt, model: t.model, effort: t.effort, permissionMode: t.permissionMode })
  const b = box.value!
  void nextTick(() => { b.focus(); b.setSelectionRange(b.value.length, b.value.length) })
}
const ASKS: Record<string, string> = {
  '': 'Uses the setting of your Claude Code.',
  plan: 'It writes a plan and waits for your OK before it changes anything.',
  manual: 'It asks before each edit and most commands.',
  acceptEdits: 'It edits files by itself and asks before most commands.',
  auto: 'A second model reviews its actions instead of asking you.'
}
const cap = (s: string): string => s[0].toUpperCase() + s.slice(1)
async function browse(): Promise<void> {
  const p = await pickFolder()
  if (p) at.value = p
}
const modal = ref<InstanceType<typeof Modal>>()
function start(): void {
  if (!form.prompt.trim() || !at.value) return
  modal.value?.close()
  dispatch(at.value, { ...form })
}
</script>

<template>
  <Modal ref="modal" title="New agent" :width="600" keep @close="state.overlay === 'new' && (state.overlay = null)">
    <form @submit.prevent="start" @keydown.enter.meta="start" @keydown.enter.ctrl="start">
      <div class="from" role="group" aria-label="Start from"><button v-for="t in templates" :key="t.from + t.title" type="button" class="btn" :title="[t.about, t.from && `From ${t.from}`].filter(Boolean).join('. ')" @click="fill(t)">{{ t.title }}</button></div>
      <label>What should it do?<textarea ref="box" v-model="form.prompt" required placeholder="Describe the task as you would to a colleague." /></label>
      <label>Folder
        <span class="line">
          <select v-model="at" required><option v-for="p in places" :key="p" :value="p">{{ label(p) }}</option></select>
          <button type="button" class="btn" @click="browse">Browse…</button>
        </span>
      </label>
      <label>Name<input v-model="form.name" type="text" maxlength="100" placeholder="Optional. Claude picks one." /></label>
      <div class="three">
        <label>Model<select v-model="form.model"><option v-for="m in MODELS" :key="m" :value="m">{{ m ? cap(m) : 'Default' }}</option></select></label>
        <label>Effort<select v-model="form.effort"><option v-for="m in EFFORTS" :key="m" :value="m">{{ m ? cap(m) : 'Default' }}</option></select></label>
        <label>Permissions
          <select v-model="form.permissionMode">
            <option value="">Default</option><option value="plan">Plan first</option><option value="manual">Manual</option><option value="acceptEdits">Accept edits</option><option value="auto">Auto</option>
          </select>
        </label>
      </div>
      <p class="dim">{{ ASKS[form.permissionMode] }}</p>
      <footer>
        <button type="button" class="btn" @click="modal?.close()">Cancel</button>
        <button type="submit" class="btn primary" :disabled="!form.prompt.trim() || !at">Start agent</button>
      </footer>
    </form>
  </Modal>
</template>

<style scoped>
form { display: grid; gap: 13px; }
.from { display: flex; flex-wrap: wrap; gap: 6px; }
.from .btn { height: 26px; padding: 0 10px; font-size: 12px; }
label { display: grid; gap: 5px; color: var(--dim); }
label > *, .line > * { color: var(--text); }
.line { display: flex; gap: 8px; }
.line select { min-width: 0; flex: 1; }
.three { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.three + p { margin-top: -6px; }
select { height: 32px; }
footer { display: flex; justify-content: flex-end; gap: 8px; }
</style>
