import { computed, nextTick, ref, watch } from 'vue'
import { nameOf, partsOf, type WebTab } from '../../shared/web'
import { activate, docs, forget, inFront, seen, startWith, type Doc } from './docs'
import { propose } from './mention'
import { inBrowser } from './settings'
import { fail, state, toast } from './store'

/** Web pages in tabs. The page itself is above the window and belongs to the main process, so here is only what is around it. */
export type WebDoc = Doc & { web: WebTab }
export const isWeb = (d: Doc | null | undefined): d is WebDoc => !!d?.web
/** The web page that can be seen. */
export const onScreen = computed(() => (isWeb(seen.value) ? seen.value : null))

export const here = (url: string): void => void window.api.webOpen(url).catch(fail)

const keyFor = (id: string): string => `web:${id}`
function put(t: WebTab, front: boolean): void {
  const key = keyFor(t.id)
  const before = docs.find((d) => d.key === key)
  if (before) Object.assign(before, { web: t, path: nameOf(t) })
  else docs.push({ key, root: '', path: nameOf(t), hash: null, dirty: false, conflict: false, gone: false, diff: false, text: false, code: false, web: t })
  if (!front) return void (!before && t.top && startWith(docs.find((d) => d.key === key)!))
  // It would open behind these. The other two can hold something half done.
  if (state.overlay !== 'setup' && state.overlay !== 'extensions') state.overlay = null
  activate(docs.find((d) => d.key === key)!)
  // Over the chat it has the place for itself, so the keyboard goes along.
  if (t.url) void nextTick(() => { if (inFront.value) focusPage() })
}
window.api.onWeb(put)
window.api.onWebGone((id) => { const d = docs.find((x) => x.key === keyFor(id)); if (d) forget(d) })
/** What the search in the page on screen found: which one is marked, and how many there are. */
export const found = ref<[at: number, of: number] | null>(null)
window.api.onWebFound((id, at, of) => { if (id === onScreen.value?.web.id) found.value = [at, of] })
window.api.onWebFull(() => toast('There are 40 web pages open. Close some of them first.'))
window.api.onWebDownload((name, url) => toast(`Claudus does not save files from websites${name ? `, such as ${name}` : ''}.`, url ? { label: 'Open in your browser', run: () => inBrowser(url) } : undefined))
window.api.onWebText((id, text) => {
  const d = docs.find((x) => x.key === keyFor(id))
  propose(`${text.split('\n').map((l) => `> ${l}`).join('\n')}\n\nFrom ${d?.web?.url ?? 'a website'}\n`)
})
void window.api.webList().then((all) => all.forEach((t) => put(t, false)), fail)

/** Puts its address into the message. The person sends it. */
export function addAddress(d: WebDoc): void {
  if (d.web.url) propose(`${d.web.url} `)
  else toast('This tab has no address yet.')
}

/** What the project's own servers say they have. */
export const servers = computed(() => [...new Set(state.shells.flatMap((p) => (p.url && p.exit === undefined ? [p.url] : [])))])
export const short = (url: string): string => partsOf(url).join('')

// ---- Its place, and what lies over it ----

/** Someone drags the edge of a part. The page would swallow the pointer. */
export const gripping = ref(false)
/** Where the page goes. It is set by the tab. */
export const area = ref<HTMLElement>()
/** How the page looked when something came to lie over it. */
export const still = ref<{ url: string; width: string; height: string } | null>(null)
const frames = (n: number): Promise<void> => new Promise((r) => { const go = (): void => void (n-- ? requestAnimationFrame(go) : r()); go(); setTimeout(r, 200) })

function room(): DOMRect | null {
  const el = area.value
  if (!el || !onScreen.value?.web.url || onScreen.value.web.error || !el.checkVisibility({ visibilityProperty: true })) return null
  const r = el.getBoundingClientRect()
  return r.width > 1 && r.height > 1 ? r : null
}
const under = (r: DOMRect): boolean => gripping.value || [...document.querySelectorAll('dialog[open], :popover-open')].some((e) => {
  const o = e.getBoundingClientRect()
  return o.width > 0 && o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top
})
let last = ''
async function move(id: string, r: DOMRect | null): Promise<void> {
  const at = r && { x: r.x, y: r.y, width: r.width, height: r.height }
  const now = JSON.stringify([id, at, devicePixelRatio])
  if (now === last) return
  last = now
  await window.api.webPlace(id, at)
}
let busy = false
let again = false
let covered = ''
/** Moves the page to its place. While a menu or another window lies over it, a picture stands in for it. */
export async function place(): Promise<void> {
  if (busy) return void (again = true)
  busy = true
  try {
    do {
      again = false
      const id = onScreen.value?.web.id ?? ''
      const r = room()
      if (r && under(r)) {
        if (covered !== id) {
          const url = await window.api.webPicture(id)
          still.value = url ? { url, width: `${r.width}px`, height: `${r.height}px` } : null
          covered = id
          // The picture is there before the page goes.
          await frames(2)
          again = true
          continue
        }
        await move(id, null)
      } else {
        await move(id, r)
        if (covered) {
          await frames(2)
          covered = ''
          still.value = null
          if (returns && document.activeElement === document.body) focusPage()
          returns = false
        }
      }
    } while (again)
  } catch (e) {
    fail(e)
  } finally {
    busy = false
  }
}
/** Called while a web page is on screen. Says how to stop. */
export function keepPlace(): () => void {
  const go = (): void => void place()
  const sizes = new ResizeObserver(go)
  if (area.value) sizes.observe(area.value)
  addEventListener('resize', go)
  // A menu or a window opens or closes.
  document.addEventListener('toggle', go, true)
  // For what says nothing, such as a window that is taken away while it is open.
  const often = setInterval(go, 250)
  go()
  return () => {
    sizes.disconnect()
    removeEventListener('resize', go)
    document.removeEventListener('toggle', go, true)
    clearInterval(often)
    go()
  }
}
watch([() => state.overlay, () => state.opening, () => state.toast, () => state.large, gripping, onScreen], () => void place(), { flush: 'post' })

/** The keyboard goes back to the page once what lies over it is gone. */
let returns = false
export function giveBack(taken: boolean): void {
  const r = room()
  if (!taken) focusPage()
  else returns = !!r && under(r)
}
export const focusPage = (): void => { if (onScreen.value) void window.api.webFocus(onScreen.value.web.id) }

// ---- Shortcuts ----

/** Set by the bar of the tab. */
export const bar = { address: (): void => {}, find: (): void => {} }
export const newTab = (): void => void window.api.webOpen('').catch(fail)
export function onPage(fn: (d: WebDoc) => unknown): void {
  if (onScreen.value) fn(onScreen.value)
  else toast('Open a web page first.')
}
export const step = (what: 'back' | 'forward' | 'reload' | 'stop') => (): void => onPage((d) => void window.api.webAct(d.web.id, what))
