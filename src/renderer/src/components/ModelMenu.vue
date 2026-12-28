<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { byId, levelName, type Model } from '../../../shared/models'
import type { Tune } from '../chat'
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

const newest = computed(() => models.value.list.filter((m) => !m.older))
const older = computed(() => models.value.list.filter((m) => m.older))
const more = ref(false)
const chosen = (m: Model): boolean => !props.usual && props.model === m
const usualName = computed(() => byId(models.value, models.value.usual.id)?.name ?? '')

/** The level on the slider, also when it is only the usual one of this model. */
const level = computed(() => props.effort || props.model?.effort || '')
/** Where the handle is while someone drags it. */
const held = ref<number>()
const at = computed(() => held.value ?? props.levels.indexOf(level.value))
const shown = computed(() => props.levels[at.value] ?? '')
const spot = computed(() => (at.value < 0 ? Math.floor(props.levels.length / 2) : at.value))
const place = (i: number): string => `${(i / Math.max(1, props.levels.length - 1)) * 100}%`
const read = (e: Event): number => Number((e.target as HTMLInputElement).value)
function pickLevel(e: Event): void {
  held.value = undefined
  const next = props.levels[read(e)]
  if (next && next !== props.effort) emit('tune', { effort: next })
}
</script>

<template>
  <Menu ref="menu" label="Model and effort" :up="up">
    <template #button><span class="fact">{{ name }}<span v-if="level" class="dim">{{ levelName(level) }}</span><span v-if="ultracode" class="ultra">Ultracode</span><Icon name="down" /></span></template>
    <template #default><div class="model">
      <div role="radiogroup" aria-label="Model">
        <button v-if="usual !== undefined" type="button" role="radio" :aria-checked="usual" class="entry" @click="emit('tune', { model: '' })"><Icon v-if="usual" name="check" /><span v-else class="none" /><strong>Default</strong><small>{{ usualName ? `${usualName}, as set in Claude Code` : 'What your Claude Code is set to' }}</small></button>
        <button v-for="m in newest" :key="m.value" type="button" role="radio" :aria-checked="chosen(m)" class="entry" @click="emit('tune', { model: m.value })"><Icon v-if="chosen(m)" name="check" /><span v-else class="none" /><strong>{{ m.name }}</strong><small v-if="m.about">{{ m.about }}</small></button>
        <template v-if="older.length">
          <button type="button" class="entry" :aria-expanded="more" @click="more = !more"><Icon name="chevron" :class="{ open: more }" /><span class="dim">Earlier versions</span></button>
          <div v-if="more" class="older"><button v-for="m in older" :key="m.value" type="button" role="radio" :aria-checked="chosen(m)" class="btn" :class="{ primary: chosen(m) }" @click="emit('tune', { model: m.value })">{{ m.name }}</button></div>
        </template>
      </div>
      <hr />
      <div v-if="levels.length > 1" class="effort" :class="{ unset: at < 0 }">
        <div class="line"><label :for="id">Effort</label><strong>{{ shown ? levelName(shown) : 'Default' }}</strong><span v-if="shown && !effort && held === undefined" class="dim">default</span><button v-if="usual !== undefined && effort" type="button" class="dim reset" @click="emit('tune', { effort: '' })">Use default</button></div>
        <div class="track" :style="{ '--at': place(spot) }">
          <i v-for="(l, i) in levels" :key="l" :class="{ on: at >= 0 && i <= spot }" :style="{ left: place(i) }" />
          <input :id="id" type="range" min="0" :max="levels.length - 1" step="1" :value="spot" :aria-valuetext="shown ? levelName(shown) : 'Default'" @input="held = read($event)" @change="pickLevel" @click="at < 0 && pickLevel($event)" />
        </div>
        <div class="line ends dim"><span>Faster</span><span>Thinks longer</span></div>
      </div>
      <p v-else class="dim">{{ name }} has no effort levels.</p>
      <label v-if="canUltracode" class="switch-row"><span><strong :class="{ ultra: ultracode }">Ultracode</strong><small>Claude shares bigger tasks out over several agents. Slower, and uses more of your limits.</small></span><input type="checkbox" class="switch" role="switch" aria-label="Ultracode" :checked="ultracode" @change="emit('tune', { ultracode: ($event.target as HTMLInputElement).checked })" /></label>
      <p class="dim note">{{ note }}</p>
    </div></template>
  </Menu>
</template>

<style scoped>
.model { width: 300px; }
.ultra { color: var(--violet); }
.open { transform: rotate(90deg); }
.older { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px 8px 6px 32px; }
.older .btn { height: 24px; padding: 0 8px; font-size: 12px; }
.effort { padding: 4px 8px; }
.line { display: flex; align-items: baseline; gap: 6px; }
.line strong { font-weight: 500; color: var(--strong); }
.line label { color: var(--dim); }
.reset { margin-left: auto; font-size: 12px; }
.reset:hover { color: var(--text); text-decoration: underline; }
.ends { justify-content: space-between; font-size: 11px; }
/* The handle is 16 px wide, so the first and last mark are 8 px from the ends. */
.track { position: relative; height: 26px; margin: 0 8px; }
.track::before, .track::after { content: ''; position: absolute; top: 11px; left: 0; height: 4px; border-radius: 2px; }
.track::before { right: 0; background: var(--control-hover); }
.track::after { width: var(--at); background: var(--accent); }
.unset .track::after { width: 0; }
.track i { position: absolute; z-index: 1; top: 11px; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: var(--faint); }
.track i.on { background: var(--on-accent); }
input[type='range'] { position: absolute; z-index: 2; inset: 0 -8px; width: calc(100% + 16px); height: 26px; margin: 0; appearance: none; background: none; cursor: pointer; border-radius: 8px; }
input[type='range']::-webkit-slider-thumb { appearance: none; width: 16px; height: 16px; border-radius: 50%; background: var(--strong); border: 3px solid var(--accent); }
.unset input[type='range']::-webkit-slider-thumb { background: var(--raised); border-color: var(--faint); }
.switch-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 8px; }
.switch-row strong { display: block; font-weight: 500; }
.switch-row strong:not(.ultra) { color: var(--strong); }
.switch-row small { display: block; color: var(--dim); font-size: 12px; }
.switch-row .switch:checked { background-color: var(--violet); }
.note { font-size: 12px; }
</style>
