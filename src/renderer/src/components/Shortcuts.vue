<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { chordText, clash, FIXED, refused, SHORTCUTS, type Shortcut } from '../../../shared/shortcuts'
import { chordOf, CLAUDE_COMMANDS, keyText, MAC, pressed, recording, shortcuts } from '../keys'
import { change, settings } from '../settings'
import { openExtension, state } from '../store'
import Icon from './Icon.vue'

const find = ref(state.findKeys)
state.findKeys = ''
const text = (chord: string): string => chordText(chord, MAC)
const words = computed(() => find.value.trim().toLowerCase().split(/\s+/).filter(Boolean))
/** By what it does, by its group, or by its keys as they are shown. */
const matches = (what: string, keys: string): boolean => words.value.every((w) => `${what} ${keys}`.toLowerCase().includes(w))
const groups = computed(() => {
  const all = new Map<string, Shortcut[]>()
  for (const s of shortcuts.value) if (matches(`${s.name} ${s.group}`, keyText(s.id))) all.set(s.group, [...(all.get(s.group) ?? []), s])
  const own = new Set(SHORTCUTS.map((s) => s.group))
  return [...all].map(([name, list]) => ({ name, list, ext: own.has(name) || name === CLAUDE_COMMANDS ? '' : list[0].id.split(':')[1] }))
})
const fixed = computed(() => FIXED.map(([what, mac, other]) => ({ what, keys: text(MAC ? mac : other) })).filter((f) => matches(f.what, f.keys)))

const usual = (s: Shortcut): string => s.keys[MAC ? 0 : 1]
const changed = (s: Shortcut): boolean => Object.hasOwn(settings.keys, s.id)
const mine = computed(() => Object.keys(settings.keys).length)

// ---- Setting one ----
/** The one that waits for its keys. */
const setting = ref('')
/** The keys that are held, while there is no shortcut yet. */
const held = ref('')
const problem = ref('')
/** Someone else has these keys. */
const taken = ref<{ by: Shortcut; chord: string } | null>(null)
function clear(): void {
  held.value = problem.value = ''
  taken.value = null
}
watch(setting, (id) => { recording.value = !!id; clear() })
onBeforeUnmount(() => { recording.value = false })

const root = ref<HTMLElement>()
/** The keyboard stays on the shortcut that was changed. */
function done(): void {
  const id = setting.value
  setting.value = ''
  if (id) void nextTick(() => root.value?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.focus())
}
function store(patch: Record<string, string | undefined>): void {
  const next = { ...settings.keys }
  for (const [id, chord] of Object.entries(patch)) {
    if (chord === undefined) delete next[id]
    else next[id] = chord
  }
  void change({ keys: next })
}
function give(s: Shortcut, chord: string, from?: Shortcut): void {
  // Its own usual keys need no note, so a later version can still change them.
  store({ [s.id]: chord === usual(s) ? undefined : chord, ...(from ? { [from.id]: '' } : {}) })
  done()
}
function choose(s: Shortcut, chord: string): void {
  clear()
  const digits = usual(s).endsWith('1-9')
  if (digits && !/[1-9]$/.test(chord)) return void (problem.value = 'This one is for nine chats, so it needs a number. Hold your keys and press 1.')
  const keys = digits ? chord.replace(/(?:1-)?[1-9]$/, '1-9') : chord
  problem.value = refused(keys, MAC)
  if (problem.value) return
  const by = shortcuts.value.find((o) => o.id !== s.id && clash(chordOf(o.id), keys))
  if (by) taken.value = { by, chord: keys }
  else give(s, keys)
}
function reset(s: Shortcut): void {
  setting.value = s.id
  // After the watcher, which clears what an earlier one said.
  void nextTick(() => (usual(s) ? choose(s, usual(s)) : give(s, '')))
}
const none = (s: Shortcut): void => { store({ [s.id]: usual(s) ? '' : undefined }); done() }

function key(e: KeyboardEvent): void {
  const s = shortcuts.value.find((x) => x.id === setting.value)
  if (!s) return
  const plain = !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey
  // Still a way out, and a way to the buttons under it.
  if (plain && (e.key === 'Tab' || ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement).closest('.asks')))) return
  e.preventDefault()
  e.stopImmediatePropagation()
  if (plain && e.key === 'Escape') return done()
  if (plain && (e.key === 'Backspace' || e.key === 'Delete')) return none(s)
  const [chord] = pressed(e)
  if (chord) { if (!e.repeat) choose(s, chord) } else hold(e)
}
function hold(e: KeyboardEvent): void {
  if (!setting.value || taken.value || problem.value) { if (e.type === 'keydown') clear(); else return }
  held.value = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Cmd'].filter(Boolean).map((k) => `${k}+`).join('')
}
const heldText = computed(() => held.value && text(`${held.value}…`))
addEventListener('keydown', key, true)
addEventListener('keyup', hold, true)
onBeforeUnmount(() => { removeEventListener('keydown', key, true); removeEventListener('keyup', hold, true) })
const start = (id: string): void => { setting.value = setting.value === id ? '' : id }

const sure = ref(false)
const resetAll = (): void => { sure.value = false; setting.value = ''; void change({ keys: {} }) }
</script>

<template>
  <div ref="root" class="shortcuts">
    <div class="search">
      <input v-model="find" type="text" spellcheck="false" placeholder="Find a shortcut, by what it does or by its keys" aria-label="Find a shortcut" @focus="setting = ''" />
      <template v-if="sure"><span>Reset all {{ mine }}?</span><button class="btn primary" @click="resetAll">Reset</button><button class="btn" @click="sure = false">Keep</button></template>
      <button v-else-if="mine" class="btn quiet" @click="sure = true">Reset all</button>
    </div>
    <p class="dim hint">Click a shortcut to change it.</p>

    <component :is="g.name === CLAUDE_COMMANDS ? 'details' : 'section'" v-for="g in groups" :key="g.name" :open="g.name === CLAUDE_COMMANDS && words.length ? true : undefined">
      <summary v-if="g.name === CLAUDE_COMMANDS"><Icon name="chevron" /><h3>{{ g.name }}</h3><span class="dim">Give your favorites a shortcut. They go to the chat on screen.</span></summary>
      <h3 v-else>{{ g.name }}<button v-if="g.ext" class="link" @click="openExtension(g.ext)">Manage this extension</button></h3>
      <div v-for="s in g.list" :key="s.id" class="line" :class="{ now: setting === s.id }">
        <span class="grow" :class="{ mono: g.name === CLAUDE_COMMANDS }">{{ s.name }}</span>
        <button v-if="changed(s) && setting !== s.id" class="icon-btn small" :title="usual(s) ? `Back to ${text(usual(s))}` : 'Remove this shortcut'" :aria-label="usual(s) ? `Set ${s.name} back to ${text(usual(s))}` : `Remove the shortcut of ${s.name}`" @click="reset(s)"><Icon name="undo" /></button>
        <button class="keys" :class="{ own: changed(s), none: !chordOf(s.id) }" :data-id="s.id" :aria-label="setting === s.id ? `Press the keys for ${s.name}` : `${s.name}: ${keyText(s.id) || 'no shortcut'}. Change it`" @click="start(s.id)">{{ setting === s.id ? (taken ? text(taken.chord) : heldText || 'Press the keys…') : keyText(s.id) || 'Add' }}</button>
        <div v-if="setting === s.id" class="asks" role="status">
          <template v-if="taken"><span class="grow careful">{{ text(taken.chord) }} is “{{ taken.by.name }}” now.</span><button class="btn primary" @click="give(s, taken.chord, taken.by)">Use it here instead</button></template>
          <span v-else-if="problem" class="grow careful">{{ problem }}</span>
          <span v-else class="grow dim">Hold {{ MAC ? '⌘, ⌃ or ⌥' : 'Ctrl or Alt' }} and press a key.</span>
          <button v-if="chordOf(s.id)" class="btn" title="Backspace" @click="none(s)">No shortcut</button><button class="btn" title="Esc" @click="done">Cancel</button>
        </div>
      </div>
    </component>
    <section v-if="fixed.length">
      <h3>Always the same</h3>
      <div v-for="f in fixed" :key="f.what" class="line"><span class="grow">{{ f.what }}</span><kbd>{{ f.keys }}</kbd></div>
    </section>
    <p v-if="!groups.length && !fixed.length" class="dim">Nothing found.</p>
  </div>
</template>

<style scoped>
.search { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; gap: 8px; padding-bottom: 8px; background: var(--raised); box-shadow: 0 -2px var(--raised); }
.search input { flex: 1; height: 30px; }
.hint { margin-bottom: 4px; }
h3 { display: flex; align-items: baseline; gap: 12px; margin: 16px 0 4px; font-weight: 600; color: var(--strong); }
h3 .link { font-weight: 400; font-size: 12px; color: var(--accent); }
summary { display: flex; align-items: center; gap: 6px; margin-top: 16px; list-style: none; }
summary h3 { margin: 0; }
summary .dim { font-size: 12px; }
summary svg { flex: none; width: 12px; color: var(--dim); }
[open] > summary svg { rotate: 90deg; }
.line { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; min-height: 32px; margin: 0 -8px; padding: 0 8px; border-radius: 8px; }
.line:hover { background: var(--hover); }
.line.now { background: var(--panel); }
.line kbd { margin-right: 8px; }
.grow { flex: 1; min-width: 0; }
.keys { min-width: 62px; height: 24px; padding: 0 8px; border: 1px solid var(--line); border-radius: 6px; font: 12px var(--ui); text-align: center; white-space: nowrap; color: var(--text); }
.keys:hover { border-color: var(--dim); }
.keys.own { border-color: var(--accent); color: var(--strong); }
.keys.none { border-color: transparent; color: var(--dim); }
.line:hover .keys.none, .keys.none:focus-visible { border-color: var(--line); }
.now .keys { border-color: var(--accent); color: var(--accent); }
.asks { display: flex; align-items: center; gap: 8px; width: 100%; padding: 4px 0 8px; }
.careful { color: var(--needs); }
.mono { font-size: 12.5px; }
</style>
