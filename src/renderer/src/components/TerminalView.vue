<script setup lang="ts">
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { Terminal } from '@xterm/xterm'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { isAsking, keyOf } from '../../../shared/sessions'
import { localUrl } from '../../../shared/stacks'
import { listen, unlisten } from '../ptys'
import { modeOn, ultracodeOn } from '../chat'
import { settings, theme } from '../settings'
import { fail, focusers, focusPane, outputs, paneExited, screens, state, type Pane } from '../store'
import { terminalTheme } from '../theme'

/** quiet: it runs behind the chat, so it must not take the keyboard. */
const props = defineProps<{ pane: Pane; visible: boolean; quiet?: boolean }>()
const emit = defineEmits<{ exited: [] }>()
const el = ref<HTMLElement>()
const { pane } = props
let term: Terminal | undefined
let observer: ResizeObserver | undefined
let fitter: FitAddon | undefined
let gone = false

/** Tracks whether there is unsent text, so a command isn't glued onto it. */
function track(data: string): void {
  if (/^[\r\x03\x15]$/.test(data)) pane.draft = false
  else if (data.startsWith('\x1b[200~') || !/^[\x00-\x1f\x7f]/.test(data)) pane.draft = true
}

onMounted(async () => {
  await Promise.all([document.fonts.load('13px "JetBrains Mono"'), document.fonts.load('bold 13px "JetBrains Mono"')])
  if (gone || !el.value) return
  term = new Terminal({
    fontFamily: "'JetBrains Mono', monospace", fontSize: settings.codeSize, lineHeight: 1.25, theme: terminalTheme(theme.value),
    // Programs choose colors for a dark screen. On a light one, darken what would be hard to read.
    minimumContrastRatio: theme.value.type === 'light' ? 4.5 : 1,
    cursorBlink: true, scrollback: 8000, macOptionIsMeta: false, allowProposedApi: false,
    linkHandler: { activate: (_e, url) => void window.api.openLink(url) }
  })
  const t = term
  const fit = (fitter = new FitAddon())
  t.loadAddon(fit)
  // The option above is for links that a program marks as such. This one finds those in plain text.
  t.loadAddon(new WebLinksAddon((_e, url) => void window.api.openLink(url)))
  t.open(el.value)
  fit.fit()
  t.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown') return true
    const copy = window.api.platform === 'darwin' ? e.metaKey : e.ctrlKey && e.shiftKey
    if (copy && e.key.toLowerCase() === 'c' && t.hasSelection()) {
      void navigator.clipboard.writeText(t.getSelection())
      e.preventDefault()
      return false
    }
    // On an empty prompt, ← leaves the session for Claude Code's own agent list. This app already is one.
    if (e.key === 'ArrowLeft' && pane.agent && !pane.draft && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const s = state.sessions.find((x) => keyOf(x) === pane.agent)
      if (s && !isAsking(s)) return false
    }
    return true
  })
  t.onData((d) => { track(d); void window.api.ptyInput(pane.id, d) })
  t.onResize(({ cols, rows }) => void window.api.ptyResize(pane.id, cols, rows))
  observer = new ResizeObserver(() => { if (el.value?.offsetWidth) fit.fit() })
  observer.observe(el.value)
  focusers.set(pane.id, () => t.focus())
  const screen = (): string => {
    const b = t.buffer.active
    return Array.from({ length: t.rows }, (_, i) => b.getLine(b.baseY + i)?.translateToString(true) ?? '').join('\n')
  }
  screens.set(pane.id, screen)
  /** The grey text on Claude Code's prompt. What someone typed there is not grey. */
  const hint = (): string => {
    const b = t.buffer.active
    const row = (i: number): string => b.getLine(b.baseY + i)?.translateToString(true) ?? ''
    let y = t.rows - 1
    while (y > 0 && !(/^[❯>]\s/.test(row(y)) && /^─{12,}/.test(row(y - 1)))) y--
    const out: string[] = []
    for (const top = y; y > 0 && y < t.rows && !/^─{12,}/.test(row(y)); y++) {
      const line = b.getLine(b.baseY + y)!
      for (let x = y === top ? 2 : 0; x < line.length; x++) {
        const c = line.getCell(x)
        if (c?.getChars().trim() && !c.isDim()) return ''
      }
      out.push(row(y).slice(y === top ? 2 : 0).trim())
    }
    return out.join(' ').trim()
  }
  outputs.set(pane.id, (lines) => {
    if (t.hasSelection()) return t.getSelection()
    const b = t.buffer.active
    const all: string[] = []
    for (let i = 0; i < b.length; i++) {
      const line = b.getLine(i)
      // A long line goes on in the next row.
      if (line?.isWrapped && all.length) all[all.length - 1] += line.translateToString(true)
      else all.push(line?.translateToString(true) ?? '')
    }
    return all.join('\n').trimEnd().split('\n').slice(-lines).join('\n')
  })
  let said = ''
  const findUrl = (d: string): void => {
    said = (said + d).slice(-2000)
    pane.url = localUrl(said)
  }
  let reading: ReturnType<typeof setTimeout> | undefined
  const readMode = (): void => {
    reading ??= setTimeout(() => {
      reading = undefined
      if (gone) return
      const now = screen()
      pane.mode = modeOn(now) || pane.mode
      pane.ultracode = ultracodeOn(now) ?? pane.ultracode
      pane.hint = hint()
    }, 250)
  }
  listen(pane.id, {
    data: (d) => { pane.ready = true; if (pane.task && !pane.url) findUrl(d); t.write(d, pane.agent ? readMode : undefined) },
    exit: (e) => { void paneExited(pane, e.code, e.agent); emit('exited') }
  })
  try {
    await window.api.ptyOpen(pane.id, JSON.parse(JSON.stringify(pane.req)), t.cols, t.rows)
    if (props.visible && !props.quiet) focusPane(pane.id)
  } catch (e) {
    pane.exit = -1
    fail(e)
  }
})

watch(() => props.visible, (v) => { if (v && !props.quiet) focusPane(pane.id) })
watch([theme, () => settings.codeSize], ([next, size]) => {
  if (!term) return
  term.options.theme = terminalTheme(next)
  term.options.minimumContrastRatio = next.type === 'light' ? 4.5 : 1
  if (term.options.fontSize !== size) {
    term.options.fontSize = size
    if (el.value?.offsetWidth) fitter?.fit()
  }
})
onBeforeUnmount(() => {
  gone = true
  observer?.disconnect()
  unlisten(pane.id)
  focusers.delete(pane.id)
  screens.delete(pane.id)
  outputs.delete(pane.id)
  void window.api.ptyClose(pane.id)
  term?.dispose()
})
</script>

<template><div v-show="visible" ref="el" class="term" /></template>

<style scoped>
.term { position: absolute; inset: 6px 4px 6px 12px; }
</style>
