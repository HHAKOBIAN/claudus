/** Turns a color theme of VS Code into one of Claudus. Cursor, Windsurf and VSCodium use the same files. */
import { CODE_KEYS, contrast, DARK, LIGHT, luminance, type CodeColors, type Palette, type Theme } from './theme'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

/** A theme found in another editor on this computer. */
export interface EditorTheme {
  id: string
  /** Such as "VS Code". */
  editor: string
  /** The one in use there. */
  current: boolean
  theme: Theme
}

/** JSON with comments and with commas too many, as VS Code allows it in its files. */
export function parseLoose(text: string): unknown {
  // Strings are matched first, so nothing inside them is taken for a comment.
  const plain = text.replace(/^\uFEFF/, '').replace(/("(?:[^"\\\n]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, s?: string) => s ?? ' ')
  return JSON.parse(plain.replace(/("(?:[^"\\\n]|\\.)*")|,(?=\s*[}\]])/g, (_, s?: string) => s ?? ''))
}

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const toHex = (c: number[]): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
/** part: how much of b, from 0 to 1. */
const mix = (a: string, b: string, part: number): string => { const y = rgb(b); return toHex(rgb(a).map((v, i) => v + (y[i] - v) * part)) }
/** #rgb, #rgba, #rrggbb or #rrggbbaa as it looks on this background. */
function solid(v: unknown, back: string): string | undefined {
  const m = typeof v === 'string' && /^#(?:([0-9a-f]{3,4})|([0-9a-f]{6})([0-9a-f]{2})?)$/i.exec(v.trim())
  if (!m) return undefined
  const long = (m[1] ? [...m[1]].map((c) => c + c).join('') : m[2] + (m[3] ?? '')).toLowerCase()
  const alpha = long.length > 6 ? parseInt(long.slice(6), 16) / 255 : 1
  return alpha === 1 ? `#${long.slice(0, 6)}` : mix(back, `#${long.slice(0, 6)}`, alpha)
}
/** The color, or the nearest to it that can be read on all of these. */
function readable(color: string, backs: string[], least: number): string {
  const to = luminance(backs[0]) < 0.2 ? '#ffffff' : '#000000'
  let out = color
  for (let i = 1; i <= 40 && backs.some((b) => contrast(out, b) < least); i++) out = mix(color, to, i / 40)
  return out
}
const colorful = (hex: string): boolean => { const c = rgb(hex); return Math.max(...c) - Math.min(...c) > 50 }

interface Rule { scope: string; color: string }
/** The color of a scope: the rule that names it most exactly, and of two such rules the later one. */
function colorOf(rules: Rule[], scope: string): string | undefined {
  let best: Rule | undefined
  for (const r of rules) if ((scope === r.scope || scope.startsWith(`${r.scope}.`)) && (!best || r.scope.length >= best.scope.length)) best = r
  return best?.color
}
const SCOPES: Record<Exclude<keyof CodeColors, 'name'>, string[]> = {
  comment: ['comment.line', 'comment'],
  keyword: ['keyword.control', 'keyword', 'storage.type', 'storage'],
  string: ['string.quoted', 'string'],
  escape: ['constant.character.escape', 'constant.character'],
  number: ['constant.numeric', 'constant'],
  type: ['entity.name.type', 'support.type', 'support.class', 'entity.name.class', 'entity.name'],
  tag: ['entity.name.tag'],
  attribute: ['entity.other.attribute-name'],
  punctuation: ['punctuation']
}

/** raw: its file, with everything it includes already in it. kind: what the extension calls it in its package.json. */
export function fromEditor(name: string, kind: string, raw: { colors?: unknown; tokenColors?: unknown }): Theme {
  const type = kind === 'vs' || kind === 'hc-light' ? 'light' : 'dark'
  const dark = type === 'dark'
  const own = (dark ? DARK : LIGHT).colors
  const given = isObj(raw.colors) ? raw.colors : {}
  // The editors have their own colors for what a theme leaves out.
  const panel = solid(given['editor.background'], dark ? '#000000' : '#ffffff') ?? (kind === 'hc-black' ? '#000000' : dark ? '#1e1e1e' : '#ffffff')
  /** The first of these that the theme has and that fits. */
  const first = (keys: string[], fits: (c: string) => boolean = () => true): string | undefined => keys.map((k) => solid(given[k], panel)).find((c): c is string => !!c && fits(c))
  const near = (most: number, least = 1.02) => (c: string): boolean => { const d = contrast(c, panel); return d >= least && d <= most }
  const lum = luminance(panel)
  const plain = first(['editor.foreground', 'foreground'], (c) => contrast(c, panel) > 3) ?? (dark ? '#d4d4d4' : '#1f1f1f')

  const window = first(['sideBar.background', 'activityBar.background', 'editorGroupHeader.tabsBackground', 'titleBar.activeBackground', 'statusBar.background'], (c) => luminance(c) < lum && near(dark ? 3 : 1.6, 1.05)(c))
    ?? mix(panel, '#000000', dark ? 0.35 : 0.09)
  const raised = first(['menu.background', 'dropdown.background', 'editorWidget.background', 'editorHoverWidget.background', 'input.background', 'sideBar.background'], (c) => (dark ? luminance(c) > lum : luminance(c) > 0.5) && near(1.6, 1.04)(c))
    ?? mix(panel, plain, dark ? 0.07 : 0.05)
  const hover = first(['list.hoverBackground'], near(1.8)) ?? mix(panel, plain, 0.08)
  const accent = first(['button.background', 'activityBarBadge.background', 'badge.background', 'textLink.foreground', 'focusBorder', 'progressBar.background', 'editorCursor.foreground', 'terminal.ansiBlue'], colorful) ?? own.accent
  const selected = first(['list.activeSelectionBackground', 'list.inactiveSelectionBackground', 'editor.selectionBackground'], (c) => near(4, 1.08)(c) && contrast(plain, c) > 3.5) ?? mix(panel, accent, dark ? 0.25 : 0.15)
  const line = first(['panel.border', 'sideBar.border', 'editorGroup.border', 'widget.border', 'dropdown.border', 'contrastBorder'], near(kind.startsWith('hc') ? 21 : 3, 1.12)) ?? mix(panel, plain, 0.16)

  const backs = [panel, raised, selected]
  const text = readable(plain, backs, 4.6)
  const strong = mix(text, dark ? '#ffffff' : '#000000', 0.6)
  const dim = readable(first(['descriptionForeground', 'sideBar.foreground', 'tab.inactiveForeground'], (c) => contrast(c, panel) < contrast(text, panel) * 0.85) ?? mix(text, panel, 0.3), backs, 3.6)
  const faint = readable(first(['editorLineNumber.foreground']) ?? mix(text, panel, 0.5), [panel], 2.9)
  const say = (keys: string[], or: string): string => readable(first(keys, colorful) ?? or, [panel], 4.5)
  const colors: Palette = {
    window, panel, raised, hover, selected, line, text, strong, dim, faint,
    accent: readable(accent, [panel], 4.5),
    needs: say(['editorWarning.foreground', 'list.warningForeground', 'terminal.ansiYellow'], own.needs),
    red: say(['terminal.ansiRed', 'errorForeground', 'editorError.foreground'], own.red),
    green: say(['terminal.ansiGreen', 'gitDecoration.untrackedResourceForeground'], own.green),
    yellow: say(['terminal.ansiYellow'], own.yellow),
    blue: say(['terminal.ansiBlue'], own.blue),
    magenta: say(['terminal.ansiMagenta'], own.magenta),
    cyan: say(['terminal.ansiCyan'], own.cyan),
    orange: say(['editorWarning.foreground', 'terminal.ansiBrightYellow'], own.orange),
    violet: say(['terminal.ansiBrightMagenta', 'terminal.ansiMagenta'], own.violet)
  }

  const rules: Rule[] = []
  for (const r of Array.isArray(raw.tokenColors) ? raw.tokenColors.filter(isObj) : []) {
    const color = solid(isObj(r.settings) ? r.settings.foreground : undefined, panel)
    const scopes = Array.isArray(r.scope) ? r.scope : typeof r.scope === 'string' ? r.scope.split(',') : []
    // "source.css entity" is about one place only, so it says nothing about the rest.
    if (color) for (const s of scopes) if (typeof s === 'string' && s.trim() && !/\s/.test(s.trim())) rules.push({ scope: s.trim(), color })
  }
  const code: Partial<CodeColors> = { name: readable(plain, [panel], 4.5) }
  for (const key of CODE_KEYS) {
    if (key === 'name') continue
    const color = SCOPES[key].map((s) => colorOf(rules, s)).find((c) => c)
    if (color) code[key] = readable(color, [panel], key === 'comment' ? 2.9 : 3.1)
  }
  return { name: name.trim().slice(0, 40).trim(), type, colors, code }
}
