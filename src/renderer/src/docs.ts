import { computed, reactive, shallowRef, watch } from 'vue'
import { monaco } from './monaco'
import { settings } from './settings'
import { fail, root, state, toast } from './store'

/** An open file. Models live outside Vue, which would slow them down. */
export interface Doc {
  key: string
  root: string
  path: string
  hash: string | null
  dirty: boolean
  /** The file changed on disk while there were unsaved edits here. */
  conflict: boolean
  /** The file is gone from disk, so only the comparison is shown. */
  gone: boolean
  diff: boolean
}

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

const opening = new Set<string>()
let serial = 0

export async function openFile(path: string, diff = false): Promise<void> {
  const at = root.value
  if (!at) return
  const key = `${at}\0${path}`
  const existing = docs.find((d) => d.key === key)
  if (existing) {
    existing.diff = diff || existing.gone
    if (diff) await loadOriginal(existing)
    return activate(existing)
  }
  if (opening.has(key)) return
  opening.add(key)
  try {
    const listed = state.git.changes.find((c) => c.path === path)
    const gone = listed?.status === 'D'
    const file = gone ? { text: '', hash: null } : await window.api.read(at, path)
    const uri = (kind: string): monaco.Uri => monaco.Uri.from({ scheme: kind, authority: String(++serial), path: `/${path}` })
    const model = monaco.editor.createModel(file.text, undefined, uri('work'))
    const original = monaco.editor.createModel('', undefined, uri('base'))
    models.set(key, { model, original, savedVersion: model.getAlternativeVersionId() })
    docs.push({ key, root: at, path, hash: file.hash, dirty: false, conflict: false, gone, diff: diff || gone })
    const doc = docs[docs.length - 1]
    model.onDidChangeContent(() => {
      doc.dirty = model.getAlternativeVersionId() !== models.get(key)?.savedVersion
    })
    if (doc.diff) await loadOriginal(doc)
    activate(doc)
  } catch (e) {
    fail(e)
  } finally {
    opening.delete(key)
  }
}

export async function loadOriginal(doc: Doc): Promise<void> {
  const text = await window.api.gitOriginal(doc.root, doc.path, state.diffMode).catch(() => '')
  const m = models.get(doc.key)
  if (m && m.original.getValue() !== text) m.original.setValue(text)
}

export async function toggleDiff(doc: Doc): Promise<void> {
  if (!doc.diff) await loadOriginal(doc)
  doc.diff = !doc.diff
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
  toast(`${doc.path.split('/').pop()} has unsaved changes.`, { label: 'Close without saving', run: () => drop(doc) })
}

export async function save(doc: Doc): Promise<void> {
  const m = models.get(doc.key)
  if (!m || doc.gone || !doc.dirty) return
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
      if (doc.gone || doc.conflict) continue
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
