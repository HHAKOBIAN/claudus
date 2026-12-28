export interface Settings {
  /** 'system', 'dark', 'light' or the key of a theme from an extension. */
  theme: string
  /** Text size of code, conversations and terminals. */
  codeSize: number
  /** Show a system notification when an agent needs an answer. */
  notify: boolean
  /** Window color of the last theme, so the next start doesn't flash another one. */
  background: string
}

export const CODE_SIZES = { min: 10, max: 20 }
export const DEFAULTS: Settings = { theme: 'dark', codeSize: 13, notify: true, background: '#0c0d0f' }

/** The file can be edited by hand, so anything unusable falls back to the default. */
export function cleanSettings(value: unknown): Settings {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof Settings, unknown>>
  return {
    theme: typeof v.theme === 'string' && v.theme.length < 200 ? v.theme : DEFAULTS.theme,
    codeSize: typeof v.codeSize === 'number' && Number.isFinite(v.codeSize)
      ? Math.round(Math.min(CODE_SIZES.max, Math.max(CODE_SIZES.min, v.codeSize)))
      : DEFAULTS.codeSize,
    notify: typeof v.notify === 'boolean' ? v.notify : DEFAULTS.notify,
    background: typeof v.background === 'string' && /^#[0-9a-f]{6}$/i.test(v.background) ? v.background : DEFAULTS.background
  }
}
