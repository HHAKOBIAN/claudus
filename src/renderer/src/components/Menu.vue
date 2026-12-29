<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId } from 'vue'

/** A button that opens a small panel. The browser closes it on a second click, on a click outside and on Esc. */
const props = withDefaults(defineProps<{ label: string; up?: boolean; disabled?: boolean }>(), { up: false, disabled: false })
const button = ref<HTMLButtonElement>()
const panel = ref<HTMLElement>()
const id = useId()
const open = ref(false)

async function toggled(e: Event): Promise<void> {
  open.value = (e as ToggleEvent).newState === 'open'
  removeEventListener('blur', close)
  if (!open.value) return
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
}
const close = (): void => panel.value?.hidePopover()
onBeforeUnmount(() => removeEventListener('blur', close))
const show = (): void => panel.value?.showPopover()
defineExpose({ close, show })
</script>

<template>
  <button ref="button" type="button" class="trigger" :title="label" :aria-label="label" :aria-expanded="open" :disabled="disabled" :popovertarget="id"><slot name="button" :open="open" /></button>
  <div :id="id" ref="panel" popover class="menu" role="group" :aria-label="label" @toggle="toggled"><slot v-if="open" :close="close" /></div>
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
.menu p { padding: 4px 8px; }
.menu hr { border: 0; border-top: 1px solid var(--line); margin: 6px 2px; }
</style>
