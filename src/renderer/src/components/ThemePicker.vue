<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { EditorTheme } from '../../../shared/editor-theme'
import type { Manifest } from '../../../shared/extensions'
import { codeColors, DARK, LIGHT, type Theme } from '../../../shared/theme'
import { byProject, change, extensions, fits, otherTheme, running, settings, theme } from '../settings'
import { fail, root } from '../store'
import ThemeSwatch from './ThemeSwatch.vue'

type Kind = Theme['type']
/** Which ones are shown. */
const kind = ref<Kind>(theme.value.type)
watch(() => theme.value.type, (t) => (kind.value = t))
/** The last switch, to undo it: a theme without a light sister comes back when it gets dark again. */
let last = { from: '', to: '' }
/** Also switches the window, unless that goes with the system. */
function show(k: Kind): void {
  kind.value = k
  if (settings.theme === 'system' || theme.value.type === k) return
  last = { from: settings.theme, to: last.to === settings.theme ? last.from : otherTheme() }
  void change({ theme: last.to })
}
const project = (k: Kind): string => (k === 'dark' ? 'project' : 'project-light')
const groups = computed(() => running.value.map((e) => ({ id: e.id, name: e.manifest.name, themes: e.manifest.themes.filter((t) => t.type === kind.value) })).filter((g) => g.themes.length))

/** Come with Claudus, but are not added yet. */
const examples = ref<Manifest[]>([])
void window.api.extExamples().then((all) => (examples.value = all.filter((m) => m.themes.length)), fail)
const packs = computed(() => examples.value.filter((m) => !extensions.value.some((e) => e.id === m.id)))
const names = (m: Manifest): string => m.themes.filter((t) => t.type === kind.value).map((t) => t.name).join(', ')
const dots = (m: Manifest): string[] => m.themes.filter((t) => t.type === kind.value).slice(0, 8).map((t) => t.colors.accent)
/** Themes of VS Code and editors like it on this computer. */
const theirs = ref<EditorTheme[]>([])
void window.api.editorThemes().then((all) => (theirs.value = all), fail)
const others = computed(() => theirs.value.filter((t) => t.theme.type === kind.value))
/** The one in use there. Someone may have one for the day and one for the night. */
const mine = computed(() => others.value.find((t) => t.current) ?? theirs.value.find((t) => t.current))
const all = ref(false)
const parts = (t: Theme): string[] => { const c = codeColors(t); return [t.colors.accent, c.keyword, c.string, c.type, c.number, c.tag, c.attribute, c.comment] }
const KEPT = 'vscode-themes'
async function bring(t: EditorTheme): Promise<void> {
  if (busy.value) return
  busy.value = t.id
  try {
    const key = await window.api.editorUse(t.id)
    extensions.value = await window.api.extensions()
    open.value.add(KEPT)
    await change({ theme: key })
  } catch (e) { fail(e) } finally { busy.value = '' }
}
const busy = ref('')
/** Folded, as there can be many. The one in use is open, and one that was just added. */
const open = ref(new Set([fits.value?.key ?? settings.theme].map((k) => k.split('/')[0])))
async function add(...ids: string[]): Promise<void> {
  if (busy.value) return
  busy.value = ids[0]
  try {
    for (const id of ids) await window.api.extInstall((await window.api.extPrepare({ kind: 'example', id }))!.token)
    extensions.value = await window.api.extensions()
    if (ids.length === 1) open.value.add(ids[0])
  } catch (e) { fail(e) } finally { busy.value = '' }
}
/** They are colors and nothing else, so choosing this adds the ones it needs. */
async function follow(): Promise<void> {
  if (!running.value.some((e) => e.manifest.themes.some((t) => t.for))) await add(...packs.value.filter((m) => m.themes.some((t) => t.for)).map((m) => m.id))
  await change({ theme: project(kind.value) })
}
const stripes = `linear-gradient(105deg, ${['#42b883', '#3178c6', '#f7df1e', '#e0402f', '#a97bff'].map((c, i) => `${c} ${i * 20}% ${i * 20 + 20}%`).join(', ')})`
</script>

<template>
  <div>
    <div class="head"><slot /><span class="kinds" role="group" aria-label="Dark or light"><button v-for="k in (['dark', 'light'] as const)" :key="k" :aria-pressed="kind === k" @click="show(k)">{{ k === 'dark' ? 'Dark' : 'Light' }}</button></span></div>
    <div role="radiogroup" aria-label="Theme">
      <div class="themes">
        <button role="radio" :aria-checked="settings.theme === 'system'" title="Light or dark, whatever your system is" @click="change({ theme: 'system' })"><span class="flat" :style="{ background: `linear-gradient(110deg, ${DARK.colors.panel} 50%, ${LIGHT.colors.panel} 50%)` }" /><span>System</span></button>
        <button role="radio" :aria-checked="byProject" :disabled="!!busy" title="The colors of what each project is made with" @click="follow"><span class="flat" :style="{ background: stripes }" /><span>Project</span></button>
        <button role="radio" :aria-checked="settings.theme === kind" @click="change({ theme: kind })"><ThemeSwatch :theme="kind === 'dark' ? DARK : LIGHT" /><span>{{ kind === 'dark' ? 'Dark' : 'Light' }}</span></button>
      </div>
      <p v-if="byProject" class="dim says">{{ fits ? `${fits.theme.name} fits this project. Each project gets the colors of what it is made with.` : root ? 'No theme fits this project yet. Others get the colors of what they are made with.' : 'Each project gets the colors of what it is made with.' }}</p>
      <div v-if="theirs.length" class="theirs" role="group" aria-label="Themes from your other editors">
        <div class="one">
          <span class="dots"><i v-for="(c, i) in mine ? parts(mine.theme) : others.slice(0, 8).map((t) => t.theme.colors.accent)" :key="i" :style="{ background: c }" /></span>
          <span class="grow"><strong>{{ mine ? `Your ${mine.editor} theme` : `Themes in ${theirs[0].editor}` }}</strong><span class="dim ellipsis">{{ mine ? mine.theme.name : others.map((t) => t.theme.name).join(', ') }}</span></span>
          <button v-if="others.length > (mine && others.includes(mine) ? 1 : 0)" class="link" :aria-expanded="all" @click="all = !all">{{ all ? 'Show fewer' : mine ? `All ${others.length}` : 'Choose' }}</button>
          <button v-if="mine" class="btn" :disabled="!!busy || settings.theme === `${KEPT}/${mine.theme.name}`" @click="bring(mine)">{{ settings.theme === `${KEPT}/${mine.theme.name}` ? 'In use' : 'Use it' }}</button>
        </div>
        <div v-if="all" class="themes"><button v-for="t in others" :key="t.id" :disabled="!!busy" :aria-pressed="settings.theme === `${KEPT}/${t.theme.name}`" :title="`${t.theme.name}, from ${t.editor}`" @click="bring(t)"><ThemeSwatch :theme="t.theme" /><span>{{ t.theme.name }}</span></button></div>
      </div>
      <details v-for="g in groups" :key="g.id" :open="open.has(g.id)">
        <summary><strong>{{ g.name }}</strong> <span class="dim">{{ g.themes.length }}</span></summary>
        <div class="themes"><button v-for="t in g.themes" :key="t.name" role="radio" :aria-checked="settings.theme === `${g.id}/${t.name}`" :title="t.name" @click="change({ theme: `${g.id}/${t.name}` })"><ThemeSwatch :theme="t" /><span>{{ t.name }}</span></button></div>
      </details>
    </div>
    <ul v-if="packs.length" aria-label="More themes">
      <li v-for="m in packs" :key="m.id"><span class="dots"><i v-for="(c, i) in dots(m)" :key="i" :style="{ background: c }" /></span><span class="grow"><strong>{{ m.name }}</strong><span class="dim ellipsis">{{ names(m) }}</span></span><button class="btn" :disabled="!!busy" :aria-label="`Add ${m.name}`" @click="add(m.id)">{{ busy === m.id ? 'Adding…' : 'Add' }}</button></li>
    </ul>
  </div>
</template>

<style scoped>
.head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.kinds { display: flex; margin-left: auto; padding: 2px; border-radius: 7px; background: var(--raised); }
.kinds button { padding: 2px 11px; border-radius: 5px; font-size: 12px; color: var(--dim); }
.kinds [aria-pressed='true'] { background: var(--selected); color: var(--strong); }
.flat { height: 44px; border-radius: 5px; box-shadow: 0 0 0 1px var(--line); }
.says { margin-top: 6px; }
details { margin-top: 8px; }
summary { margin-bottom: 2px; padding: 3px 0; cursor: default; }
ul { margin: 12px 0 0; padding: 0; list-style: none; border: 1px solid var(--line); border-radius: 8px; }
li, .one { display: flex; align-items: center; gap: 11px; padding: 7px 10px; }
li + li { border-top: 1px solid var(--line); }
.theirs { margin-top: 12px; border: 1px solid var(--line); border-radius: 8px; }
.theirs .themes { padding: 0 6px 8px; }
.one .btn, .one .link { flex: none; }
li .grow, .one .grow { display: grid; flex: 1; min-width: 0; }
strong { font-weight: 600; color: var(--strong); }
.dots { display: grid; grid-template-columns: repeat(4, 9px); gap: 4px; }
.dots i { height: 9px; border-radius: 50%; }
</style>
