<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { byValue, families, levelAbout, levelName, type Model } from '../../../shared/models'
import type { Tune } from '../chat'
import { chordOf, keyText, modelKeys, pairOf, tip } from '../keys'
import { models } from '../models'
import Icon from './Icon.vue'
import Menu from './Menu.vue'

/** Model, effort and ultracode of a chat. It stays open, because these are often set together. */
const props = withDefaults(defineProps<{
  /** The name on the button, with its version. */
  name: string
  model?: Model
  /** The person picked nothing, so the chat gets what Claude Code is set to. Undefined takes that choice away. */
  usual?: boolean
  /** The level that is picked or reported. Empty when it is up to Claude Code. */
  effort: string
  levels: string[]
  ultracode: boolean
  canUltracode: boolean
  note: string
  up?: boolean
}>(), { usual: undefined, model: undefined, up: false })
const emit = defineEmits<{ tune: [change: Tune] }>()

const id = useId()
const menu = ref<InstanceType<typeof Menu>>()
defineExpose({ close: () => menu.value?.close() })

const all = computed(() => families(models.value))
const chosen = (m: Model): boolean => !props.usual && props.model === m
/** The version of this family that the chat has, or else the newest. */
const current = (versions: { model: Model }[]): Model => versions.find((v) => chosen(v.model))?.model ?? versions[0].model
/** The shortcut of a family. */
const keyFor = (family: string): string => { const m = modelKeys.value.find((k) => k.name === family); return m && chordOf(m.id) ? keyText(m.id) : '' }
const effortKeys = computed(() => pairOf('effort-up', 'effort-down'))
/** They work without this menu, so its button says them. */
const hint = computed(() => [
  tip('Model and effort', 'model'),
  effortKeys.value.length && `More or less effort (${effortKeys.value.join(', ')})`,
  props.canUltracode && keyText('ultracode') && tip('Ultracode on or off', 'ultracode')
].filter(Boolean).join('\n'))
const usualName = computed(() => byValue(models.value, '')?.name ?? '')

/** The level on the slider, also when it is only the usual one of this model. */
const level = computed(() => props.effort || props.model?.effort || '')
/** Where the handle is while someone drags it. */
const held = ref<number>()
const at = computed(() => held.value ?? props.levels.indexOf(level.value))
const shown = computed(() => props.levels[at.value] ?? '')
const spot = computed(() => (at.value < 0 ? Math.floor(props.levels.length / 2) : at.value))
const part = (i: number): number => i / Math.max(1, props.levels.length - 1)
const read = (e: Event): number => Number((e.target as HTMLInputElement).value)
function pickLevel(e: Event): void {
  held.value = undefined
  const next = props.levels[read(e)]
  if (next && next !== props.effort) emit('tune', { effort: next })
}
</script>

<template>
  <Menu ref="menu" label="Model and effort" :hint="hint" opens="model" :up="up">
    <template #button><span class="fact">{{ name }}<span v-if="level" class="dim">{{ levelName(level) }}</span><span v-if="ultracode" class="ultra">Ultracode</span><Icon name="down" /></span></template>
    <template #default><div class="model">
      <div role="radiogroup" aria-label="Model">
        <button v-if="usual !== undefined" type="button" role="radio" :aria-checked="usual" class="entry" @click="emit('tune', { model: '' })"><Icon v-if="usual" name="check" /><span v-else class="none" /><strong>Default</strong><small>{{ usualName ? `${usualName}, as set in Claude Code` : 'What your Claude Code is set to' }}</small></button>
        <template v-for="f in all" :key="f.name">
          <button type="button" role="radio" :aria-checked="chosen(current(f.versions))" class="entry" @click="chosen(current(f.versions)) || emit('tune', { model: f.versions[0].model.value })"><Icon v-if="chosen(current(f.versions))" name="check" /><span v-else class="none" /><strong>{{ current(f.versions).name }}</strong><kbd v-if="keyFor(f.name)">{{ keyFor(f.name) }}</kbd><small v-if="f.about">{{ f.about }}</small></button>
          <div v-if="f.versions.length > 1 && chosen(current(f.versions))" class="versions" role="radiogroup" :aria-label="`Version of ${f.name}`"><button v-for="(v, i) in f.versions" :key="v.model.value" type="button" role="radio" :aria-checked="chosen(v.model)" :aria-label="`Version ${v.version}`" :title="i ? v.model.name : `${v.model.name}, the newest`" @click="emit('tune', { model: v.model.value })">{{ v.version }}</button></div>
        </template>
      </div>
      <hr />
      <template v-if="levels.length > 1">
        <div class="row effort">
          <label :for="id"><span class="named"><strong>Effort</strong><kbd v-for="k in effortKeys" :key="k">{{ k }}</kbd></span><span class="dim">{{ shown ? levelName(shown) : 'Default' }}</span></label>
          <div class="pill" :class="{ unset: at < 0, own: effort || held !== undefined }" :style="{ '--at': part(spot) }">
            <i v-for="(l, i) in levels" :key="l" :class="{ on: at >= 0 && i < spot }" :style="{ '--i': part(i) }" /><b />
            <input :id="id" type="range" aria-label="Effort" min="0" :max="levels.length - 1" step="1" :value="spot" :aria-valuetext="shown ? levelName(shown) : 'Default'" @input="held = read($event)" @change="pickLevel" @click="at < 0 && pickLevel($event)" />
          </div>
        </div>
        <p class="hint dim"><span>{{ shown ? levelAbout(shown) : 'Slide to choose how long Claude thinks.' }}</span><button v-if="usual !== undefined && effort" type="button" @click="emit('tune', { effort: '' })">Use default</button><span v-else-if="usual !== undefined && shown && held === undefined">Default</span></p>
      </template>
      <p v-else class="dim">{{ name }} has no effort levels.</p>
      <template v-if="canUltracode">
        <label class="row"><span class="named"><strong :class="{ ultra: ultracode }">Ultracode</strong><kbd v-if="keyText('ultracode')">{{ keyText('ultracode') }}</kbd></span><input type="checkbox" class="switch" role="switch" aria-label="Ultracode" :checked="ultracode" @change="emit('tune', { ultracode: ($event.target as HTMLInputElement).checked })" /></label>
        <p class="hint dim">Claude shares bigger tasks out over several agents. Slower, and uses more of your limits.</p>
      </template>
      <hr />
      <p class="dim note">{{ note }}</p>
    </div></template>
  </Menu>
</template>

<style scoped>
/* Narrower when a small window needs a scroll bar next to it. */
.model { width: 304px; max-width: 100%; }
.ultra { color: var(--violet); }
.versions { display: flex; flex-wrap: wrap; gap: 2px; margin: 2px 8px 6px 32px; padding: 2px; border-radius: 8px; background: var(--panel); }
.versions button { flex: 1 0 auto; min-width: 38px; height: 24px; padding: 0 7px; border-radius: 6px; font-size: 12px; text-align: center; color: var(--dim); }
.versions button:hover { color: var(--strong); }
.versions [aria-checked='true'] { background: var(--control-hover); color: var(--strong); font-weight: 500; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 34px; padding: 2px 8px; }
.row strong { font-weight: 500; }
.row strong:not(.ultra) { color: var(--strong); }
/* Long keys that someone chose go to the next line. */
.named { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 7px; min-width: 0; }
.effort label { display: flex; flex-direction: column; min-width: 0; line-height: 1.35; }
.effort label .dim { font-size: 12px; }
.row .switch:checked { background-color: var(--violet); }
.menu .hint { display: flex; justify-content: space-between; gap: 12px; padding: 0 8px 6px; font-size: 12px; min-height: 24px; }
.hint button { flex: none; color: var(--accent); }
.hint button:hover { text-decoration: underline; }
.note { font-size: 12px; }

/* The knob is as wide as the pill is high, so its middle runs from 13 px to 13 px before the end. */
.pill { position: relative; flex: none; width: 176px; height: 26px; border-radius: 13px; background: var(--control-hover); }
.pill::before { content: ''; position: absolute; inset: 0 auto 0 0; width: calc(26px + (100% - 26px) * var(--at)); border-radius: 13px; background: color-mix(in srgb, var(--control-hover) 70%, var(--strong)); transition: width .14s ease-out, background-color .14s; }
.pill.own::before { background: var(--accent); }
.pill i { position: absolute; top: 11px; left: calc(13px + (100% - 26px) * var(--i)); width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: var(--dim); }
.pill i.on { background: var(--strong); opacity: .75; }
.pill.own i.on { background: var(--on-accent); }
.pill b { position: absolute; top: 2px; left: calc(2px + (100% - 26px) * var(--at)); width: 22px; height: 22px; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px #0007; transition: left .14s ease-out, scale .1s; }
.pill:active b { scale: .92; }
.pill.unset::before, .pill.unset b { display: none; }
.pill:focus-within:has(:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
.pill input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; appearance: none; }
.pill input::-webkit-slider-thumb { appearance: none; width: 26px; height: 26px; }
@media (prefers-reduced-motion: reduce) { .pill::before, .pill b { transition: none; } }
</style>
