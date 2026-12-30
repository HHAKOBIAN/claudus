/** Menus that a shortcut can open. The same one can be there twice, with one of them out of sight. */
interface Opener { visible: () => boolean; show: (first?: string) => void }
const all = new Map<string, Set<Opener>>()

export function offer(name: string, menu: Opener): () => void {
  const list = all.get(name) ?? new Set()
  all.set(name, list.add(menu))
  return () => void list.delete(menu)
}
/** first: what gets the keyboard in it. Says whether there was one to open. */
export function openMenu(name: string, first?: string): boolean {
  const menu = [...(all.get(name) ?? [])].find((m) => m.visible())
  menu?.show(first)
  return !!menu
}

export const inSight = (e: Element | null | undefined): boolean => !!e?.checkVisibility({ visibilityProperty: true })

/** The arrow keys go through these, like in a list. */
export function roam(e: KeyboardEvent, within: Element | undefined, what: string): boolean {
  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !within) return false
  const list = [...within.querySelectorAll<HTMLElement>(what)].filter(inSight)
  if (!list.length) return false
  const at = list.indexOf(document.activeElement as HTMLElement)
  list[e.key === 'ArrowDown' ? (at + 1) % list.length : at < 0 ? list.length - 1 : (at + list.length - 1) % list.length].focus()
  e.preventDefault()
  return true
}
