import { watch } from 'vue'

/** What nobody has come back to for this long is given up, in ms. */
const OLD = 60 * 86400000
const obj = (v: string | null): Record<string, unknown> | undefined => {
  try {
    const o: unknown = JSON.parse(v ?? '')
    return o && typeof o === 'object' ? (o as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

/**
 * Keeps what is written and not sent, such as messages, for the next start. All windows have the same.
 * write: what to keep of one, nothing when it is empty. read: puts back what was kept.
 */
export function keepAll<T>(prefix: string, all: Record<string, T>, write: (one: T) => object | undefined, read: (kept: Record<string, unknown>, now: T | undefined) => T): void {
  /** As it was last written or read here, without the time. */
  const saved = new Map<string, string>()
  const take = (key: string, kept: Record<string, unknown>): void => {
    const { at: _, ...rest } = kept
    saved.set(key, JSON.stringify(rest))
    all[key] = read(rest, all[key])
  }
  for (const name of Object.keys(localStorage)) {
    if (!name.startsWith(prefix)) continue
    const kept = obj(localStorage.getItem(name))
    if (!kept || !(Date.now() - Number(kept.at) < OLD)) localStorage.removeItem(name)
    else take(name.slice(prefix.length), kept)
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  const store = (): void => {
    clearTimeout(timer)
    timer = undefined
    for (const [key, one] of Object.entries(all)) {
      const what = write(one)
      const text = what ? JSON.stringify(what) : ''
      if (text === (saved.get(key) ?? '')) continue
      saved.set(key, text)
      try {
        if (what) localStorage.setItem(prefix + key, JSON.stringify({ at: Date.now(), ...what }))
        else localStorage.removeItem(prefix + key)
      } catch { /* There is no room for it. It stays in this window. */ }
    }
  }
  watch(() => Object.values(all).map(write), () => { timer ??= setTimeout(store, 300) })
  // The window closes, or loads again.
  addEventListener('pagehide', store)
  addEventListener('storage', (e) => {
    if (!e.key?.startsWith(prefix)) return
    const key = e.key.slice(prefix.length)
    const kept = obj(e.newValue)
    if (kept) return take(key, kept)
    saved.set(key, '')
    if (key in all) all[key] = read({}, all[key])
  })
}

export const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
