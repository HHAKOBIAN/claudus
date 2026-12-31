<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { inSight, offer, roam } from '../menus'

/**
 * A button that opens a small panel. The browser closes it on a second click, on a click outside and on Esc.
 * hint: the button says something else than the name of the menu. opens: the name a shortcut knows it by.
 */
const props = withDefaults(defineProps<{ label: string; hint?: string; opens?: string; up?: boolean; disabled?: boolean }>(), { hint: undefined, opens: undefined, up: false, disabled: false })
const button = ref<HTMLButtonElement>()
const panel = ref<HTMLElement>()
const id = useId()
const open = ref(false)

async function toggled(e: Event): Promise<void> {
  open.value = (e as ToggleEvent).newState === 'open'
  removeEventListener('blur', close)
  if (!open.value) return void (byKey.value = false)
  // A click in the panel of an extension, or in another app, is only noticed this way.
  addEventListener('blur', close)
  await nextTick()
  const b = button.value!.getBoundingClientRect()
  const p = panel.value!
  const { offsetWidth: w, offsetHeight: h } = p
  p.style.left = `${Math.max(8, Math.min(b.left, innerWidth - w - 8))}px`
  // It can grow while it is open, so it is held at the side of the button.
  if (props.up) Object.assign(p.style, { bottom: `${innerHeight - b.top + 6}px`, maxHeight: `${b.top - 14}px` })
  else {
    const top = Math.min(b.bottom + 6, Math.max(8, innerHeight - h - 8))
    Object.assign(p.style, { top: `${top}px`, maxHeight: `${innerHeight - top - 8}px` })
  }
  if (byKey.value) focusStart()
}
const close = (): void => panel.value?.hidePopover()
onBeforeUnmount(() => removeEventListener('blur', close))
const show = (): void => panel.value?.showPopover()
defineExpose({ close, show })

// ---- Without the mouse ----
/** Opened with the keyboard, so the numbers that choose something are shown. */
const byKey = ref(false)
const CHOICES = '.entry:not(:disabled)'
/** What gets the keyboard once the panel is there. */
let start = ''
function openFor(first = ''): void {
  if (button.value?.disabled) return
  byKey.value = true
  start = first
  // The panel itself knows first. "open" follows a moment after Esc has closed it.
  if (panel.value?.matches(':popover-open')) focusStart()
  else show()
}
function focusStart(): void {
  const p = panel.value
  const first = start
  const to = (first && p?.querySelector<HTMLElement>(first)) || p?.querySelector<HTMLElement>('[aria-checked="true"]:not(:disabled), .entry:has(> svg:first-child):not(:disabled)') || p?.querySelector<HTMLElement>(CHOICES)
  to?.focus({ focusVisible: true } as FocusOptions)
}
function key(e: KeyboardEvent): void {
  if (!open.value) return
  const typing = (e.target as HTMLElement).matches('input[type="text"], textarea')
  if (roam(e, panel.value, `${CHOICES}, input:not([type="text"]), .versions button`)) return
  if (typing || e.altKey || e.ctrlKey || e.metaKey || !/^[1-9]$/.test(e.key)) return
  const to = [...(panel.value?.querySelectorAll<HTMLElement>(CHOICES) ?? [])].filter(inSight)[Number(e.key) - 1]
  if (!to) return
  e.preventDefault()
  to.click()
}
let forget = (): void => {}
onMounted(() => { if (props.opens) forget = offer(props.opens, { visible: () => inSight(button.value), show: openFor }) })
onBeforeUnmount(() => forget())
</script>

<template>
  <button ref="button" type="button" class="trigger" :title="hint ?? label" :aria-label="label" :aria-expanded="open" :disabled="disabled" :popovertarget="id" @keydown="key"><slot name="button" :open="open" /></button>
  <div :id="id" ref="panel" popover class="menu" :class="{ numbered: byKey }" role="group" :aria-label="label" @toggle="toggled" @keydown="key"><slot v-if="open" :close="close" /></div>
</template>

<style scoped>
.trigger { display: inline-flex; align-items: center; min-width: 0; border-radius: 7px; }
.trigger:disabled { opacity: .6; }
</style>

<style>
/* Shared with other small panels, and by everything put inside a menu. */
/* A menu in the top bar would otherwise count as a place to drag the window, and get no clicks. */
.menu { -webkit-app-region: no-drag; position: fixed; inset: auto; margin: 0; padding: 6px; overflow-y: auto; min-width: 200px; max-width: 320px; color: var(--text); background: var(--raised); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 14px 44px #0006; }
.menu .entry { display: grid; grid-template-columns: 16px 1fr; column-gap: 8px; align-items: center; width: 100%; padding: 5px 8px; border-radius: 6px; }
.menu .entry:hover:not(:disabled), .menu .entry:focus-visible { background: var(--control); }
.menu .entry:disabled { opacity: .5; }
.menu .entry strong { font-weight: 500; color: var(--strong); }
.menu .entry small { grid-column: 2; color: var(--dim); font-size: 12px; }
.menu .entry svg { color: var(--dim); }
.menu .entry .none { grid-column: 1; }
/* The first nine can be chosen with a number. */
@counter-style first-nine { system: extends decimal; range: 1 9; fallback: no-number; }
@counter-style no-number { system: cyclic; symbols: ''; suffix: ''; }
.menu.numbered { counter-reset: entry; }
.menu.numbered .entry:not(:disabled) { counter-increment: entry; }
.menu.numbered .entry:not(:disabled) strong::after { content: counter(entry, first-nine); float: right; margin-left: 10px; padding: 2px 6px; border-radius: 4px; background: var(--soft); font: 11px var(--ui); color: var(--dim); }
/* Two numbers next to each other would be one too many. */
.menu.numbered .entry kbd { display: none; }
.menu.numbered .entry:has(kbd) { grid-template-columns: 16px 1fr; }
.menu .entry:has(kbd) { grid-template-columns: 16px 1fr auto; }
.menu .entry:has(kbd) small { grid-column: 2 / 4; }
/* Without the shortcut there is no third column. */
.menu.numbered .entry:has(kbd) small { grid-column: 2; }
.menu p { padding: 4px 8px; }
.menu hr { border: 0; border-top: 1px solid var(--line); margin: 6px 2px; }
</style>
