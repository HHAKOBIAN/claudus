<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ProjectTool } from '../../../shared/linters'
import type { Settings } from '../../../shared/settings'
import { allow } from '../code'
import { keyText } from '../keys'
import { propose } from '../mention'
import { installer, start } from '../run'
import { change, settings } from '../settings'
import { fail, folderName, project, root } from '../store'

/** What code looks like, and the tools of the project on screen. */
const emit = defineEmits<{ done: [] }>()
type Key = 'formatOnSave' | 'problems' | 'brackets' | 'sticky' | 'map' | 'todos' | 'blame'
const WORK: [Key, string, string][] = [
  ['formatOnSave', 'Format when I save', 'Puts the file in the shape your project wants, each time you save it here. What Claude writes stays as it is.'],
  ['problems', 'Show problems', 'Underlines what the tools of your project find, says it at the end of the line, and counts it in Changes.']
]
const READ: [Key, string, string][] = [
  ['brackets', 'Colored brackets', 'Each pair has its own color.'],
  ['sticky', 'Keep the function in view', 'Its first line stays at the top while you scroll through it.'],
  ['todos', 'Mark TODO and FIXME', 'In comments and lists.'],
  ['blame', 'Who changed a line', 'Behind the line with the cursor: who, when and why, from git.'],
  ['map', 'Small map of the file', 'At its right side.']
]
const link = (url: string): void => void window.api.openLink(url)
const on = (e: Event): boolean => (e.target as HTMLInputElement).checked
const set = (k: Key, v: boolean): Promise<void> => change({ [k]: v } as Partial<Settings>)

const now = ref<{ allowed?: boolean; tools: ProjectTool[] } | null>(null)
async function look(): Promise<void> {
  const at = root.value
  const found = at ? await window.api.codeProject(at).catch((e) => (fail(e), null)) : null
  if (root.value === at) now.value = found
}
watch(root, look, { immediate: true })
const does = (t: ProjectTool): string => [t.format && 'formats', t.lint && 'finds problems'].filter(Boolean).join(' and ')
const where = (t: ProjectTool): string => { const d = t.dirs.filter(Boolean); return d.length ? ` in ${d.slice(0, 3).join(', ')}${d.length > 3 ? ` and ${d.length - 3} more` : ''}` : '' }
const missing = computed(() => now.value?.tools.filter((t) => t.missing === 'packages') ?? [])
async function decide(yes: boolean): Promise<void> {
  await allow(yes).catch(fail)
  await look()
}
const ASK = 'Add a formatter and a linter to this project: the ones that are usual for what it is made with. Install them, and write their settings so that they match how the code looks now. Don\'t change the existing files yet, and tell me how many of them would change.'
function ask(): void {
  emit('done')
  propose(ASK)
}
function install(): void {
  emit('done')
  if (installer.value) start(installer.value)
}
</script>

<template>
  <h3>{{ project ? `Tools of ${folderName(project)}` : 'Tools of your project' }}</h3>
  <p v-if="!root" class="dim">Open a project to see what formats and checks its code.</p>
  <p v-else-if="!now" class="dim">Looking…</p>
  <template v-else-if="now.tools.length">
    <ul class="tools">
      <li v-for="t in now.tools" :key="t.id"><strong>{{ t.name }}</strong><span class="dim">{{ t.version }} {{ does(t) }}{{ where(t) }}</span><span v-if="t.missing" class="miss">{{ t.missing === 'packages' ? 'Not installed' : 'Not found on this computer' }}</span><button v-if="t.missing === 'program'" class="link" @click="link(t.get)">Get it</button></li>
    </ul>
    <p v-if="missing.length" class="act"><button v-if="installer" class="btn" @click="install">Install the packages</button><span v-else class="dim">Install the packages of the project first.</span></p>
    <label class="field first">
      <span><strong>Use them here</strong><span class="dim block">They belong to the project, and their settings can run code, also when Claude changed them. Claudus asks once for each project.</span></span>
      <input type="checkbox" class="switch" role="switch" aria-label="Use the tools of this project" :checked="now.allowed === true" @change="decide(on($event))" />
    </label>
  </template>
  <div v-else class="none">
    <p class="dim">Nothing here formats or checks the code yet. Claudus works with ESLint, Prettier, Biome, Ruff, Black, rustfmt and gofmt.</p>
    <button class="btn" @click="ask">Let Claude add them</button>
  </div>

  <label v-for="[k, name, says] in WORK" :key="k" class="field">
    <span><strong>{{ name }}</strong><span class="dim block">{{ says }}</span></span>
    <input type="checkbox" class="switch" role="switch" :aria-label="name" :checked="settings[k]" @change="set(k, on($event))" />
  </label>
  <h3 class="part">Easier to read</h3>
  <label v-for="[k, name, says] in READ" :key="k" class="field small">
    <span><strong>{{ name }}</strong><kbd v-if="keyText(k)">{{ keyText(k) }}</kbd><span class="dim block">{{ says }}</span></span>
    <input type="checkbox" class="switch" role="switch" :aria-label="name" :checked="settings[k]" @change="set(k, on($event))" />
  </label>
</template>

<style scoped>
h3, strong { font-weight: 600; color: var(--strong); }
h3 { margin-bottom: 8px; }
.part { margin: 18px 0 4px; font-size: 14px; }
.tools { margin: 0 0 10px; padding: 0; list-style: none; border: 1px solid var(--line); border-radius: 8px; }
li { display: flex; align-items: center; gap: 8px; padding: 7px 11px; }
li + li { border-top: 1px solid var(--line); }
li .dim { flex: 1; min-width: 0; }
.miss { color: var(--needs); font-size: 12px; }
.act { margin: 0 0 10px; }
.none { display: flex; align-items: center; justify-content: space-between; gap: 20px; margin-bottom: 14px; }
.none .btn { flex: none; }
.link { color: var(--accent); }
.field { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 12px 0; border-top: 1px solid var(--line); }
.field.first { border-top: 0; padding-top: 2px; }
.field.small { padding: 8px 0; }
.part + .field { border-top: 0; }
.block { display: block; }
kbd { margin-left: 8px; }
</style>
