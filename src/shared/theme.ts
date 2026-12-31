/**
 * One palette for the interface, the editor and the terminals.
 * Theme extensions set any of these; the rest comes from the built-in theme of the same type.
 */
export const COLOR_KEYS = [
  'window', 'panel', 'raised', 'hover', 'selected', 'line',
  'text', 'strong', 'dim', 'faint', 'accent', 'needs',
  'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'orange', 'violet'
] as const
export type Palette = Record<(typeof COLOR_KEYS)[number], string>

/** What code is made of. A theme can color each part, and what it leaves out gets one of the colors above. */
export const CODE_KEYS = ['comment', 'keyword', 'string', 'escape', 'number', 'type', 'tag', 'attribute', 'name', 'punctuation'] as const
export type CodeColors = Record<(typeof CODE_KEYS)[number], string>

export interface Theme {
  name: string
  type: 'dark' | 'light'
  colors: Palette
  code?: Partial<CodeColors>
  /** What the projects it fits are made with, in the names of shared/stacks.ts. */
  for?: string[]
}

export const DARK: Theme = {
  name: 'Dark',
  type: 'dark',
  colors: {
    window: '#0c0d0f', panel: '#18191c', raised: '#212327', hover: '#24262a', selected: '#2a3340', line: '#2c2e34',
    text: '#d9dbe0', strong: '#f3f4f6', dim: '#969ba5', faint: '#6c727d', accent: '#5aa2f5', needs: '#f0b660',
    red: '#f0808a', green: '#7fcb93', yellow: '#ebcd8f', blue: '#86c1f7',
    magenta: '#e39bdb', cyan: '#7fd1c7', orange: '#efb880', violet: '#b3a4f2'
  }
}

export const LIGHT: Theme = {
  name: 'Light',
  type: 'light',
  colors: {
    window: '#e6e8ec', panel: '#ffffff', raised: '#f3f4f6', hover: '#eff1f4', selected: '#dce8fa', line: '#d5d8de',
    text: '#2a2d33', strong: '#0f1115', dim: '#596070', faint: '#737985', accent: '#1d63c4', needs: '#945600',
    red: '#b3273a', green: '#1f7a3a', yellow: '#7a5a00', blue: '#1c5fb0',
    magenta: '#9a2f8c', cyan: '#0b6f68', orange: '#9a4b12', violet: '#5b45b8'
  }
}

/**
 * The theme for a project: the first part of it that has one, by its framework and else by its language. Someone who has only
 * the themes for languages gets the one of TypeScript for Vue.
 */
export function fitting<T extends { theme: Theme }>(themes: readonly T[], made: readonly { name: string; language?: string }[], type: Theme['type']): T | undefined {
  const fits = (name?: string): T | undefined => (name ? themes.find((t) => t.theme.type === type && t.theme.for?.includes(name)) : undefined)
  for (const m of made) {
    const t = fits(m.name) ?? fits(m.language)
    if (t) return t
  }
  return undefined
}
/** Its sister in the other brightness, as "Vue light" is to "Vue": from the same extension, and its name begins with the same word. */
export function sister<T extends { from: string; theme: Theme }>(themes: readonly T[], of: T): T | undefined {
  const first = (t: T): string => t.theme.name.split(' ')[0]
  return of.from ? themes.find((t) => t.from === of.from && t.theme.type !== of.theme.type && first(t) === first(of)) : undefined
}

export const codeColors = ({ colors: c, code }: Theme): CodeColors => ({
  comment: c.faint, keyword: c.cyan, string: c.magenta, escape: c.orange, number: c.yellow, type: c.blue, tag: code?.keyword ?? c.blue,
  attribute: c.orange, name: c.text, punctuation: c.dim, ...code
})

const channel = (hex: string, at: number): number => parseInt(hex.slice(at, at + 2), 16)

export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = channel(hex, i) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** CSS variables for a theme. Extension panels get the same ones. */
export function cssVars(t: Theme): Record<string, string> {
  const vars: Record<string, string> = {}
  for (const k of COLOR_KEYS) vars[`--${k}`] = t.colors[k]
  const onAccent = contrast('#ffffff', t.colors.accent) >= 4.5 ? '#ffffff' : '#0c0d0f'
  return { ...vars, '--on-accent': onAccent }
}
