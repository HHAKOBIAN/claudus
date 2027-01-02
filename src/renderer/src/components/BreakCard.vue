<script setup lang="ts">
import { computed } from 'vue'
import { LATER } from '../../../shared/breaks'
import { atWork, breaks, endBreak, left, startBreak } from '../breaks'
import { tip } from '../keys'
import Icon from './Icon.vue'

/** over: on top of a file that covers the list. */
defineProps<{ over?: boolean }>()
const idea = computed(() => breaks.value.on ?? breaks.value.due)
const clock = computed(() => `${Math.floor(left.value / 60)}:${String(left.value % 60).padStart(2, '0')}`)
const other = (): void => void window.api.breakOther()
const later = (): void => void window.api.breakLater()
</script>

<template>
  <section v-if="idea" class="break" :class="{ over }" aria-label="Break" :role="breaks.on ? undefined : 'status'">
    <template v-if="breaks.on">
      <p><strong>{{ idea.title }}</strong><span class="time" role="timer" :aria-label="`${Math.ceil(left / 60)} minutes left`">{{ clock }}</span></p>
      <p class="dim">{{ idea.text }}</p>
      <div class="acts"><button class="btn" :title="tip('End the break', 'break')" @click="endBreak">I'm back</button></div>
    </template>
    <template v-else>
      <button class="icon-btn x" aria-label="Skip this break" title="Skip this break" @click="endBreak"><Icon name="close" /></button>
      <p><strong>{{ idea.title }}</strong></p>
      <p class="dim">{{ atWork }} at the screen. {{ idea.text }}</p>
      <div class="acts"><button class="btn primary" :title="tip('Start the break', 'break')" @click="startBreak()">Take {{ idea.minutes }} min</button><button class="btn" title="Something else to do" @click="other">Other</button><button class="btn" :title="`Ask again in ${LATER} minutes`" @click="later">Later</button></div>
    </template>
  </section>
</template>

<style scoped>
.break { position: relative; display: grid; gap: 4px; margin: 0 8px 8px; padding: 9px 11px 11px; border: 1px solid var(--line); border-radius: 10px; background: var(--raised); font-size: 12px; }
.over { position: fixed; left: 14px; bottom: 14px; z-index: 15; width: 260px; margin: 0; box-shadow: 0 10px 34px #0006; }
.break p { display: flex; align-items: baseline; gap: 10px; padding-right: 20px; line-height: 1.4; }
.break strong { flex: 1; font-size: 13px; color: var(--strong); }
.time { margin-right: -20px; font-variant-numeric: tabular-nums; color: var(--strong); }
.acts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 5px; }
.acts .btn { flex: none; height: 26px; padding: 0 9px; }
.x { position: absolute; right: 6px; top: 6px; }
</style>
