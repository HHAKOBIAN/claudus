import { computed, ref, shallowRef } from 'vue'
import { worked, type Breaks } from '../../shared/breaks'
import { fail } from './store'

/** What the clock in the main process says. It is the same for every window. */
export const breaks = shallowRef<Breaks>({ every: 0, since: 0, due: null, on: null, until: 0 })
const take = (b: Breaks): void => {
  breaks.value = b
  clearInterval(timer)
  tick()
  if (b.on || b.due) timer = setInterval(tick, b.on ? 1000 : 20_000)
}
let timer: ReturnType<typeof setInterval> | undefined
const now = ref(Date.now())
const tick = (): void => { now.value = Date.now() }
window.api.onBreaks(take)
void window.api.breaks().then(take, () => {})

/** Seconds of the break that are left. */
export const left = computed(() => Math.max(0, Math.ceil((breaks.value.until - now.value) / 1000)))
/** How long you have been at work, in words. */
export const atWork = computed(() => worked(breaks.value.since, now.value))
export const startBreak = (id = ''): void => void window.api.breakTake(id).catch(fail)
export const endBreak = (): void => void window.api.breakEnd().catch(fail)
export const toggleBreak = (): void => (breaks.value.on ? endBreak() : startBreak())
