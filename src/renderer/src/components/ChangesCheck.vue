<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { inWords, type Check, type ProjectTool } from '../../../shared/linters'
import { allow, answered, asksFor } from '../code'
import { propose } from '../mention'
import { docs } from '../docs'
import { settings } from '../settings'
import { fail, root, state, toast } from '../store'
import Icon from './Icon.vue'

/** What the tools of the project say about the files that changed, before they are committed. It only looks while it is on screen. */
const emit = defineEmits<{ counts: [Record<string, { n: number; error: boolean }>] }>()
const now = ref<Check | null>(null)
const tools = ref<{ allowed?: boolean; tools: ProjectTool[] } | null>(null)
const busy = ref(false)
const usable = computed(() => tools.value?.tools.filter((t) => t.lint && !t.missing) ?? [])
const names = computed(() => usable.value.map((t) => t.name).join(' and '))

let again = false
/** fresh: which tools there are, too. */
async function look(fresh = false): Promise<void> {
  const at = root.value
  if (!at || !settings.problems) return void (now.value = null)
  if (busy.value) return void (again = true)
  busy.value = true
  try {
    if (fresh || !tools.value) tools.value = await window.api.codeProject(at)
    if (root.value !== at) return void (again = true)
    const paths = state.git.changes.filter((c) => c.status !== 'D').map((c) => c.path)
    const found = tools.value?.allowed && usable.value.length && paths.length ? await window.api.codeCheck(at, paths) : null
    if (root.value !== at) return void (again = true)
    if (JSON.stringify(found) !== JSON.stringify(now.value)) now.value = found
  } catch (e) {
    fail(e)
  } finally {
    busy.value = false
    if (again) {
      again = false
      soon(700, true)
    }
  }
}
let timer: ReturnType<typeof setTimeout> | undefined
/** Claude often changes several files in a row. */
function soon(ms = 700, fresh = false): void {
  clearTimeout(timer)
  timer = setTimeout(() => void look(fresh), ms)
}
// A file can change without a sign of it in the list. Files that are as before cost next to nothing.
const often = setInterval(() => { if (!busy.value && document.hasFocus() && tools.value?.allowed) void look() }, 3000)
const back = (): void => soon(0, true)
addEventListener('focus', back)
watch(root, () => { now.value = tools.value = null; soon(0) })
watch(answered, () => soon(0, true))
watch([() => state.git.changes, () => settings.problems], () => soon())
soon(0)
onBeforeUnmount(() => {
  clearTimeout(timer)
  clearInterval(often)
  removeEventListener('focus', back)
})
watch(now, (c) => emit('counts', Object.fromEntries((c?.files ?? []).map((f) => [f.path, { n: f.problems.length, error: f.problems.some((p) => p.level === 'error') }]))))

const total = computed(() => now.value?.files.reduce((n, f) => n + f.problems.length, 0) ?? 0)
const errors = computed(() => !!now.value?.files.some((f) => f.problems.some((p) => p.level === 'error')))
const fixable = computed(() => now.value?.files.filter((f) => f.problems.some((p) => p.fix || (p.rule && now.value?.by.includes('Biome')))).map((f) => f.path) ?? [])
const by = computed(() => now.value?.by.join(' and ') ?? '')

const fixing = ref(false)
async function fix(): Promise<void> {
  const at = root.value
  if (!at || fixing.value) return
  // What is typed here and not saved would be in the way.
  const open = new Set(docs.filter((d) => d.root === at && d.dirty).map((d) => d.path))
  const paths = fixable.value.filter((p) => !open.has(p))
  if (!paths.length) return toast('Save the open files first.')
  fixing.value = true
  try {
    const { changed, failed } = await window.api.codeFixFiles(at, paths)
    toast(failed || (changed.length ? `Fixed what ${by.value} can fix, in ${changed.length === 1 ? '1 file' : `${changed.length} files`}.` : `${by.value} can't fix these by itself.`))
    soon(0)
  } catch (e) {
    fail(e)
  } finally {
    fixing.value = false
  }
}
function ask(): void {
  const lines = now.value!.files.flatMap((f) => f.problems.map((p) => `- ${f.path}, ${inWords(p)}`))
  propose(`${by.value} ${now.value!.by.length > 1 ? 'find' : 'finds'} ${total.value === 1 ? 'a problem' : `${total.value} problems`} in the files that changed:\n${lines.slice(0, 30).join('\n')}${lines.length > 30 ? `\n- and ${lines.length - 30} more` : ''}\n\nFix ${total.value === 1 ? 'it' : 'them'}.`)
}
async function answer(yes: boolean): Promise<void> {
  await allow(yes).catch(fail)
}
</script>

<template>
  <div v-if="settings.problems && tools && tools.allowed === undefined && usable.length && state.git.changes.length && !asksFor" class="check ask">
    <span>{{ names }} can check these files. Settings of a project can run code, also when Claude changed them.</span>
    <button class="btn" @click="answer(false)">No</button><button class="btn primary" @click="answer(true)">Use {{ usable.length > 1 ? 'them' : 'it' }}</button>
  </div>
  <div v-else-if="now && (now.of || now.failed.length)" class="check" role="status">
    <template v-if="total">
      <Icon name="warn" :class="errors ? 'error' : 'warning'" /><span class="says ellipsis" :title="`${by}, in ${now.files.length === 1 ? '1 file' : `${now.files.length} files`}`">{{ total === 1 ? '1 problem' : `${total} problems` }}</span>
      <button v-if="fixable.length" class="btn" :disabled="fixing" title="Lets the tools of the project solve what they can, and saves the files" @click="fix">{{ fixing ? 'Fixing…' : 'Fix' }}</button>
      <button class="btn" title="Writes the problems into your message, for you to send" @click="ask">Ask Claude</button>
    </template>
    <span v-else-if="now.failed.length" class="says bad">{{ now.failed[0] }}</span>
    <template v-else><Icon name="check" class="fine" /><span class="says dim">{{ by }} {{ now.by.length > 1 ? 'find' : 'finds' }} no problems</span></template>
  </div>
</template>

<style scoped>
.check { flex: none; display: flex; align-items: center; gap: 6px; min-height: 36px; padding: 4px 8px 4px 12px; border-top: 1px solid var(--line); font-size: 12px; }
.says { flex: 1; min-width: 0; color: var(--strong); }
.dim { color: var(--dim); }
.btn { flex: none; height: 25px; padding: 0 9px; font-size: 12px; }
.ask { flex-wrap: wrap; justify-content: flex-end; padding: 8px; }
.ask span { flex: 1 1 100%; padding: 0 4px; }
svg { flex: none; }
.error { color: var(--red); }
.warning { color: var(--needs); }
.fine { color: var(--green); }
.bad { color: var(--red); overflow-wrap: anywhere; }
</style>
