import { reactive, shallowRef, watch } from 'vue'
import { opensHere, written, type Found } from '../../shared/paths'
import { items } from './chat'
import { openFile } from './docs'
import { fail, root, state, toast } from './store'
import { FILE_MANAGER } from './words'

/** What is really there of all the names in the chat. Only those can be clicked. */
const found = reactive(new Map<string, Found>())
const asked = new Set<string>()
const wanted = new Map<string, Set<string>>()
let timer: ReturnType<typeof setTimeout> | undefined

function want(at: string, name: string): void {
  wanted.set(at, (wanted.get(at) ?? new Set()).add(name))
  timer ??= setTimeout(ask, 50)
}
async function ask(): Promise<void> {
  const all = [...wanted]
  wanted.clear()
  timer = undefined
  for (const [at, names] of all)
    for (let list = [...names]; list.length; list = list.slice(200)) {
      const some = list.slice(0, 200)
      const there = await window.api.look(at, some).catch(() => null)
      there?.forEach((f, i) => {
        const key = `${at}\0${some[i]}`
        if (!f) found.delete(key)
        else if (JSON.stringify(found.get(key)) !== JSON.stringify(f)) found.set(key, f)
      })
    }
}

/** What a name in the chat stands for, as soon as that is known. */
export function pathOf(name: string): Found | undefined {
  const at = root.value
  if (!at || !name) return undefined
  const key = `${at}\0${name}`
  if (!asked.has(key)) {
    if (asked.size > 5000) {
      asked.clear()
      found.clear()
    }
    asked.add(key)
    want(at, name)
  }
  return found.get(key)
}

// Claude often names a file before it writes it, and some go away again.
let again: ReturnType<typeof setTimeout> | undefined
watch([() => items.value.length, () => state.git], () => {
  again ??= setTimeout(() => {
    again = undefined
    const at = root.value
    if (!at || document.hidden) return
    for (const key of [...asked].slice(-600)) if (key.startsWith(`${at}\0`)) want(at, key.slice(at.length + 1))
  }, 1200)
})
/** Names of files that are offered, or would be once they are there. Git says nothing about those in other folders. */
export const offered = shallowRef<string[]>([])
setInterval(() => {
  const at = root.value
  if (at && !document.hidden) offered.value.slice(-60).forEach((name) => want(at, name))
}, 3000)

/** The small menu of a path or a link. */
export const chosen = shallowRef<{ file: Found; link?: undefined; at: DOMRect; own?: Own } | { link: string; file?: undefined; at: DOMRect; own?: undefined } | null>(null)
/** What can have a window of its own: a folder, or the project of an agent. */
interface Own { cwd: string; agent?: string }

/** Next to what was clicked, or at the pointer for a click with the right button. */
function placeOf(e: Event): { at: DOMRect; ready: Promise<unknown> } {
  const right = e.type === 'contextmenu' && e instanceof MouseEvent
  // On a Mac this comes while the button is still down, and letting it go would close the menu again.
  const down = right && e.buttons > 0
  return {
    at: right && (e.clientX || e.clientY) ? new DOMRect(e.clientX, e.clientY, 0, 0) : (e.currentTarget as Element).getBoundingClientRect(),
    ready: down ? new Promise((r) => { addEventListener('pointerup', () => setTimeout(r), { once: true, capture: true }); setTimeout(r, 800) }) : Promise.resolve()
  }
}
async function now(name: string): Promise<Found | null> {
  return (await window.api.look(root.value ?? '', [name]).catch((e) => (fail(e), [null])))[0]
}

export const openHere = (f: Found, diff = false): Promise<void> => openFile(f.inside || f.path, diff, true)

/** Copy it, show it, open it or save it somewhere else. */
export async function pathMenu(e: Event, name: string, own?: Own): Promise<void> {
  e.preventDefault()
  e.stopPropagation()
  const { at, ready } = placeOf(e)
  const file = await now(name)
  await ready
  if (file) chosen.value = { file, at, own }
  else toast('It is not there any more.')
}

/** Copy a link, or choose where it opens. */
export async function linkMenu(e: Event, link: string): Promise<void> {
  e.preventDefault()
  e.stopPropagation()
  const { at, ready } = placeOf(e)
  await ready
  chosen.value = { link, at }
}

/** Text in this project, pictures, PDFs and pages open in a tab. For everything else there is the menu. */
export async function openPath(e: Event, name: string, diff = false): Promise<void> {
  const { at } = placeOf(e)
  const file = await now(name)
  if (file && opensHere(file)) return openHere(file, diff)
  if (file) return void (chosen.value = { file, at })
  // A file that Claude deleted can still be compared with what it was.
  const gone = state.git.changes.find((c) => c.status === 'D' && (name === c.path || name.replaceAll('\\', '/').endsWith(`/${c.path}`)))
  if (gone) return openFile(gone.path, true)
  toast(`${written(name).split(/[\\/]/).pop() || name} is not there.`)
}

export const showPath = (path: string): void => void window.api.showPath(path).catch(fail)
export const savePath = (path: string): void => void window.api.savePath(path).then(saved, fail)
/** Says where something was saved, with a way to get there. */
export function saved(to: string): void {
  if (to) toast(`Saved as ${to}`, { label: `Show in ${FILE_MANAGER}`, run: () => showPath(to) })
}
