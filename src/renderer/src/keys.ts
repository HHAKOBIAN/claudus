import { computed, ref, watch } from 'vue'
import { COMMANDS } from '../../shared/commands'
import { families, PLANNER, type Model } from '../../shared/models'
import { assigned, chordsOf, chordText, find, forTerminal, IN_PAGES, SHORTCUTS, type Press, type Shortcut } from '../../shared/shortcuts'
import { models } from './models'
import { running, settings } from './settings'

export const MAC = window.api.platform === 'darwin'

/** The models by the name of their family, so a shortcut for Opus always means the newest one. */
export const modelKeys = computed<{ id: string; name: string; model: Model }[]>(() =>
  families(models.value).map((f) => ({ id: `model:${f.versions[0].model.value === PLANNER ? PLANNER : f.name.toLowerCase()}`, name: f.name, model: f.versions[0].model })))

const none = ['', ''] as const
/** For what is a part of Claudus. */
const OURS: Record<string, readonly [mac: string, other: string]> = { 'ext:little-office:panel:0': ['Alt+Shift+Cmd+D', 'Alt+Shift+D'] }
/** What extensions added. A panel has its place in the list as its name, like the tab that shows it. */
const added = computed<Shortcut[]>(() => running.value.flatMap(({ id, manifest: m }) => [
  ...m.panels.map((p, i) => ({ id: `ext:${id}:panel:${i}`, name: `Show the panel ${p.title}` })),
  ...m.commands.map((c) => ({ id: `ext:${id}:command:${c.title}`, name: c.title })),
  ...m.templates.map((t) => ({ id: `ext:${id}:template:${t.title}`, name: `New chat: ${t.title}` })),
  ...m.themes.map((t) => ({ id: `ext:${id}:theme:${t.name}`, name: `Theme ${t.name}` }))
].map((a) => ({ ...a, id: a.id.slice(0, 200), group: m.name, keys: OURS[a.id] ?? none }))))

export const CLAUDE_COMMANDS = 'Commands of Claude Code'
/** Everything that can have a shortcut. */
export const shortcuts = computed<Shortcut[]>(() => {
  const at = SHORTCUTS.findIndex((s) => s.id === 'effort')
  const own = modelKeys.value.map((m, i): Shortcut => ({
    id: m.id, name: `Use ${m.name}`, group: SHORTCUTS[at].group, keys: i < 9 ? [`Alt+Cmd+${i + 1}`, `Alt+${i + 1}`] : none
  }))
  return [
    ...SHORTCUTS.slice(0, at), ...own, ...SHORTCUTS.slice(at), ...added.value,
    ...COMMANDS.map((c): Shortcut => ({ id: `claude:${c.name}`, name: c.name, group: CLAUDE_COMMANDS, keys: none }))
  ]
})
const keys = computed(() => assigned(shortcuts.value, settings.keys, MAC))
export const chordOf = (id: string): string => keys.value.get(id) ?? ''
export const keyText = (id: string): string => { const c = chordOf(id); return c && chordText(c, MAC) }
/** The keys for more and for less of something: "⌥⌘↑↓" when only the arrow differs, or else each of them. */
export const pairOf = (more: string, less: string): string[] => {
  const [a, b] = [keyText(more), keyText(less)]
  return a.endsWith('↑') && b === `${a.slice(0, -1)}↓` ? [`${a}↓`] : [a, b].filter(Boolean)
}
/** A tooltip with the shortcut behind it, if there is one. */
export const tip = (text: string, id: string): string => { const k = keyText(id); return k ? `${text} (${k})` : text }

// ---- Listening ----

/** What is written on each key. It can change while the app runs, when someone picks another keyboard. */
let layout: { get(code: string): string | undefined } | undefined
const readLayout = (): void => void (navigator as { keyboard?: { getLayoutMap(): Promise<typeof layout> } }).keyboard?.getLayoutMap().then((m) => (layout = m), () => {})
export const pressOf = (e: KeyboardEvent): Press => ({ key: e.key, code: e.code, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, cmd: e.metaKey })
export const pressed = (e: KeyboardEvent): string[] => (e.isComposing || e.getModifierState('AltGraph') ? [] : chordsOf(pressOf(e), layout))

/** The keys of "Chat 1 to 9" are held, without a number yet. The list shows the numbers then. */
export const holding = ref(false)
let wait: ReturnType<typeof setTimeout> | undefined
function hold(e?: KeyboardEvent): void {
  clearTimeout(wait)
  holding.value = false
  const chord = chordOf('chat')
  if (!e || !chord.endsWith('1-9') || !/^(Control|Alt|Shift|Meta)$/.test(e.key)) return
  const mods = [e.ctrlKey && 'Ctrl+', e.altKey && 'Alt+', e.shiftKey && 'Shift+', e.metaKey && 'Cmd+'].filter(Boolean).join('')
  // A moment later, so that they don't flash up with every other shortcut.
  if (mods + '1-9' === chord) wait = setTimeout(() => (holding.value = !recording.value), 350)
}

/** The shortcut that is being done was pressed in a web page. */
export const fromPage = ref(false)

/** The next keys are meant for the settings, which set a shortcut to them. */
export const recording = ref(false)
/** Goes on for as long as the keys are held. */
const REPEATS = new Set(['effort-up', 'effort-down', 'text-larger', 'text-smaller', 'next-tab', 'previous-tab', 'next-chat', 'previous-chat'])

/** The editor and the terminal keep what they need themselves, unless the person chose these keys for something here. */
function keeps(at: Element | null, id: string, chord: string): boolean {
  if (Object.hasOwn(settings.keys, id)) return false
  if (at?.closest('.monaco-editor')) return !!SHORTCUTS.find((s) => s.id === id)?.editor
  return !!at?.closest('.xterm') && forTerminal(chord, MAC)
}

/** back: for the web page that gave its keyboard away. taken: something here uses it now. */
export function startKeys(act: (id: string, n: number) => void, back: (taken: boolean) => void): void {
  readLayout()
  addEventListener('focus', readLayout)
  // Letting go of Alt shows the menu on Linux and Windows, but not when it was part of a shortcut.
  let alt = false
  addEventListener('blur', () => hold())
  addEventListener('keyup', (e) => {
    hold()
    if (e.key !== 'Alt' || !alt) return
    alt = false
    e.preventDefault()
  }, true)
  // Before the editor and the terminal, which would take some of them.
  addEventListener('keydown', (e) => {
    hold(e)
    if (recording.value) return
    const hit = find(keys.value, pressed(e))
    if (!hit || keeps(document.activeElement, hit.id, hit.chord)) return
    e.preventDefault()
    e.stopImmediatePropagation()
    alt = e.altKey && !MAC
    if (!e.repeat || REPEATS.has(hit.id)) act(hit.id, hit.n)
  }, true)
  // Keys pressed in the panel of an extension, or in a page or a PDF, never get here. The main process sends these.
  watch(keys, (all) => {
    const each = (chords: string[]): string[] => chords.flatMap((c) => (c.endsWith('1-9') ? [...'123456789'].map((d) => c.slice(0, -3) + d) : [c]))
    void window.api.setKeys(each([...all.values()]), each([...all].filter(([id]) => IN_PAGES.has(id)).map(([, c]) => c)))
  }, { immediate: true })
  window.api.onKey((chord, web) => {
    const hit = find(keys.value, [chord])
    if (!hit) return
    if (web) (document.activeElement as HTMLElement | null)?.blur()
    fromPage.value = !!web
    act(hit.id, hit.n)
    fromPage.value = false
    // The page gave the keyboard away for this. If nothing here took it, the page goes on with it.
    if (web) setTimeout(() => back(document.activeElement !== document.body), 150)
  })
}
