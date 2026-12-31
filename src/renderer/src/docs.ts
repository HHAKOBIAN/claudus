import { computed, reactive, shallowRef, watch } from 'vue'
import type { PageRef } from '../../shared/pages'
import { hasText, isFull, lookOf } from '../../shared/paths'
import type { View } from '../../shared/types'
import { monaco } from './monaco'
import { change, settings } from './settings'
import { began, fail, message, root, state, toast } from './store'
import { FILE_MANAGER } from './words'

/** An open file, or a page of Claude. Models live outside Vue, which would slow them down. */
export interface Doc {
  key: string
  root: string
  /** In the folder on screen, or a full path. For a page of Claude, its name. */
  path: string
  hash: string | null
  dirty: boolean
  /** The file changed on disk while there were unsaved edits here. */
  conflict: boolean
  /** The file is gone from disk, so only the comparison is shown. */
  gone: boolean
  diff: boolean
  /** How it looks: a picture, a PDF or a page. */
  view?: View
  /** Its text is here, to read and change. */
  text: boolean
  /** The text is on screen, and not how it looks. */
  code: boolean
  /** Its text is here only to read, because it is not in the project. */
  fixed?: boolean
  /** The address of a page that Claude published. */
  page?: string
}
export const nameOf = (d: Doc): string => (d.page ? d.path : d.path.split(/[\\/]/).pop()!)

interface Models { model: monaco.editor.ITextModel; original: monaco.editor.ITextModel; savedVersion: number }

export const docs = reactive([] as Doc[])
export const models = new Map<string, Models>()
const activeByRoot = reactive({} as Record<string, string | undefined>)

export const tabs = computed(() => docs.filter((d) => d.root === root.value))
export const active = computed(() => tabs.value.find((d) => d.key === activeByRoot[root.value ?? '']) ?? null)
export const editorRef = shallowRef<monaco.editor.ICodeEditor | null>(null)
export const dirtyCount = computed(() => docs.filter((d) => d.dirty).length)
watch(dirtyCount, (n) => void window.api.setUnsaved(n))

export function activate(d: Doc): void {
  activeByRoot[d.root] = d.key
  if (d.root === root.value) state.front = 'file'
}

// ---- Where it is ----

/** The chat and the files share one place, so one of them is on top. */
export const sharing = computed(() => tabs.value.length > 0 && (settings.files === 'tab' || settings.files === 'over'))
/** The file on top hides the chat. */
export const inFront = computed(() => sharing.value && state.front === 'file' && !!active.value)
/** The file that can be seen. */
export const seen = computed(() => (sharing.value && !inFront.value ? null : active.value))
/** Goes through the tabs, the chat is one of them when they share a place. */
export function cycle(by: number): void {
  const all = [...(sharing.value ? [null] : []), ...tabs.value]
  if (all.length < 2) return
  const next = all[(all.indexOf(seen.value) + by + all.length) % all.length]
  if (next) activate(next)
  else state.front = 'chat'
}

/** Set by the editor, which goes to the same place in the text. */
export const editor = { turn: (_text: boolean): void => {} }

const opening = new Set<string>()
let serial = 0

/** Markdown opens the way the last one was looked at. A very long one would take a while to draw. */
const asText = (v: View): boolean => settings.markdown === 'text' || v.size > 500_000

/** look: a page opens as it looks, and not as its text. Pictures and PDFs always do, unless their changes are asked for. */
export async function openFile(path: string, diff = false, look = false): Promise<void> {
  const at = root.value
  if (!at) return
  const key = `${at}\0${path}`
  const existing = docs.find((d) => d.key === key)
  if (existing) {
    if (existing.text) {
      existing.diff = diff || existing.gone
      if (diff) await loadOriginal(existing)
      if (existing.view?.look === 'markdown') existing.code = diff || asText(existing.view)
      else if (existing.view && (diff || look)) existing.code = diff
    }
    return activate(existing)
  }
  if (opening.has(key)) return
  opening.add(key)
  try {
    const listed = state.git.changes.find((c) => c.path === path)
    const gone = listed?.status === 'D'
    const kind = lookOf(path)
    if (gone && !hasText(path)) return toast(`${path.split('/').pop()} was deleted, so there is nothing to show.`)
    const view = kind && !gone ? await window.api.view(at, path).catch((e): undefined => { if (kind !== 'markdown' || isFull(path)) throw e }) : undefined
    // How it looks can also be shown for one that is too large to edit, or that is not in this folder.
    const read = view?.text !== undefined ? { text: view.text, hash: null } : !hasText(path) || isFull(path) ? undefined : gone ? { text: '', hash: null } : await window.api.read(at, path).catch((e) => { if (!view || kind === 'markdown') throw e })
    if (!read) {
      docs.push({ key, root: at, path, hash: null, dirty: false, conflict: false, gone: false, diff: false, view, text: false, code: false })
      return activate(docs[docs.length - 1])
    }
    const file = read
    const uri = (kind: string): monaco.Uri => monaco.Uri.from({ scheme: kind, authority: String(++serial), path: `/${path}` })
    const model = monaco.editor.createModel(file.text, undefined, uri('work'))
    const original = monaco.editor.createModel('', undefined, uri('base'))
    models.set(key, { model, original, savedVersion: model.getAlternativeVersionId() })
    docs.push({ key, root: at, path, hash: file.hash, dirty: false, conflict: false, gone, diff: diff || gone, view, text: true, fixed: view?.text !== undefined, code: !view || diff || (kind === 'page' && !look) || (kind === 'markdown' && asText(view)) })
    const doc = docs[docs.length - 1]
    model.onDidChangeContent(() => {
      doc.dirty = !doc.fixed && model.getAlternativeVersionId() !== models.get(key)?.savedVersion
    })
    if (doc.diff) await loadOriginal(doc)
    activate(doc)
  } catch (e) {
    // Such as a video. Another program can open it.
    toast(message(e), { label: `Show in ${FILE_MANAGER}`, run: () => void window.api.showPath(isFull(path) ? path : `${at}/${path}`).catch(fail) })
  } finally {
    opening.delete(key)
  }
}

/** A page that Claude published. A newer version of it goes in the same tab. */
export async function openPage(p: PageRef): Promise<void> {
  const at = root.value
  if (!at) return
  const key = `${at}\0${p.url}`
  try {
    const view = await window.api.viewPage(p.use)
    const existing = docs.find((d) => d.key === key)
    if (existing) Object.assign(existing, { view, path: p.title })
    else docs.push({ key, root: at, path: p.title, hash: null, dirty: false, conflict: false, gone: false, diff: false, view, text: false, code: false, page: p.url })
    activate(docs.find((d) => d.key === key)!)
  } catch (e) {
    toast(message(e), { label: 'Open on claude.ai', run: () => void window.api.openLink(p.url) })
  }
}

/** Lets a page load what it wants from other computers, until Claudus is closed. */
export async function goOnline(doc: Doc): Promise<void> {
  if (!doc.view) return
  await window.api.viewOnline(doc.view.id)
  doc.view = { ...doc.view, online: true, url: `${doc.view.url}&online` }
}

/** Between how a file looks and its text. Markdown remembers it for the next file. */
export function showText(doc: Doc, on: boolean): void {
  doc.code = on
  if (doc.view?.look === 'markdown') void change({ markdown: on ? 'text' : 'formatted' })
}

export async function loadOriginal(doc: Doc): Promise<void> {
  const text = await window.api.gitOriginal(doc.root, doc.path, state.diffMode, began.value).catch(() => '')
  const m = models.get(doc.key)
  if (m && m.original.getValue() !== text) m.original.setValue(text)
}

export async function toggleDiff(doc: Doc): Promise<void> {
  const { diff, code } = doc
  if (!diff) await loadOriginal(doc)
  doc.diff = !diff
  // Whoever asked for the formatted text meanwhile keeps that.
  if (doc.diff && doc.code === code) doc.code = true
}

function drop(doc: Doc): void {
  const list = tabs.value
  const i = list.indexOf(doc)
  if (active.value === doc) activeByRoot[doc.root] = (list[i + 1] ?? list[i - 1])?.key
  docs.splice(docs.indexOf(doc), 1)
  if (!tabs.value.length) state.front = 'chat'
  const m = models.get(doc.key)
  models.delete(doc.key)
  // Let the editor switch models before these go away.
  setTimeout(() => { m?.model.dispose(); m?.original.dispose() })
}

export function closeDoc(doc: Doc): void {
  if (!doc.dirty) return drop(doc)
  toast(`${nameOf(doc)} has unsaved changes.`, { label: 'Close without saving', run: () => drop(doc) })
}

/** Set by code.ts, which puts a file in shape before it is saved, when the person wants that. */
export const before = { save: async (_doc: Doc): Promise<void> => {} }
const saving = new Map<string, Promise<void>>()
/** One after the other: a second one would find the file different from what it was. */
export function save(doc: Doc): Promise<void> {
  const next = (saving.get(doc.key) ?? Promise.resolve()).then(() => saveNow(doc))
  saving.set(doc.key, next)
  return next
}
async function saveNow(doc: Doc): Promise<void> {
  if (!models.has(doc.key) || doc.gone || !doc.dirty) return
  await before.save(doc)
  const m = models.get(doc.key)
  if (!m || !doc.dirty) return
  const version = m.model.getAlternativeVersionId()
  try {
    const r = await window.api.write(doc.root, doc.path, m.model.getValue(), doc.hash)
    if (!r.ok) {
      doc.conflict = true
      return
    }
    doc.hash = r.hash
    doc.conflict = false
    m.savedVersion = version
    doc.dirty = m.model.getAlternativeVersionId() !== version
  } catch (e) {
    fail(e)
  }
}

export async function reload(doc: Doc): Promise<void> {
  const m = models.get(doc.key)
  if (!m) return
  try {
    const file = await window.api.read(doc.root, doc.path)
    // An edit rather than setValue, so undo and the scroll position survive.
    if (file.text !== m.model.getValue())
      m.model.pushEditOperations([], [{ range: m.model.getFullModelRange(), text: file.text }], () => null)
    m.savedVersion = m.model.getAlternativeVersionId()
    Object.assign(doc, { hash: file.hash, dirty: false, conflict: false })
  } catch (e) {
    fail(e)
  }
}

/** Keeps the edits made here. The next save replaces what is on disk. */
export async function keepMine(doc: Doc): Promise<void> {
  doc.hash = await window.api.hash(doc.root, doc.path)
  doc.conflict = false
}

let checking = false
async function checkDisk(): Promise<void> {
  if (checking || document.hidden) return
  checking = true
  try {
    for (const doc of [...tabs.value]) {
      if (doc.gone || doc.page) continue
      if (doc.view) {
        const next = await window.api.view(doc.root, doc.path).catch(() => null)
        if (!next && !doc.text) drop(doc)
        // The address changes with the file, so the new version loads by itself.
        else if (next && next.at !== doc.view.at) {
          doc.view = next
          if (next.text !== undefined) models.get(doc.key)?.model.setValue(next.text)
        }
      }
      if (!doc.text || doc.fixed || doc.conflict) continue
      const before = doc.hash
      const now = await window.api.hash(doc.root, doc.path)
      if (now === before || doc.hash !== before || !models.has(doc.key)) continue
      if (doc.dirty) doc.conflict = true
      else if (now === null) drop(doc)
      else await reload(doc)
    }
  } finally {
    checking = false
  }
}
setInterval(() => void checkDisk(), 1500)
watch(() => state.git, () => { for (const d of tabs.value) if (d.diff) void loadOriginal(d) })
