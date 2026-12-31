import { computed, reactive, ref, watch } from 'vue'
import { inWords, TOOLS, type Checked, type Edit, type Helpers, type Problem, type ToolId } from '../../shared/linters'
import { isFull } from '../../shared/paths'
import type { Blame } from '../../shared/types'
import { active, before, docs, editorRef, models, seen, type Doc } from './docs'
import { ASKS, askAbout, propose } from './mention'
import { formatWith, monaco, ownFormatter } from './monaco'
import { installer, start } from './run'
import { change, settings } from './settings'
import { message, root, state, toast } from './store'

type Model = monaco.editor.ITextModel
const { Error: ERROR, Warning: WARNING, Info: INFO } = monaco.MarkerSeverity

/** A problem in an open file, from a tool of the project or from the editor itself, which sees what can't be read. */
export interface Shown { line: number; column: number; level: 'error' | 'warning' | 'info'; message: string; rule: string; by: string }
export interface About {
  helpers?: Helpers
  problems: Shown[]
  /** Tools that could not check it, and why. */
  failed: string[]
  /** Some of the problems go away with "Fix". */
  fixable: boolean
  /** ESLint has rules about how code looks, so it can format too. */
  styles: boolean
}
const about = reactive<Record<string, About>>({})
export const aboutOf = (doc: Doc): About => (about[doc.key] ??= { problems: [], failed: [], fixable: false, styles: false })
export const here = computed(() => (seen.value?.text ? aboutOf(seen.value) : null))

/** Its text belongs to the project and can change. */
export const isCode = (d: Doc | null): d is Doc => !!d && d.text && !d.fixed && !d.gone && !d.page && !isFull(d.path)
const modelOf = (d: Doc): Model | undefined => models.get(d.key)?.model
const docOf = (m: Model): Doc | undefined => docs.find((d) => modelOf(d) === m)
/** Longer than this, it is hardly written by a person, and every look at it takes a while. */
const LONG = 500_000

// ---- What the project has for a file ----

async function look(doc: Doc, fresh = false): Promise<Helpers | undefined> {
  const now = await window.api.codeHelpers(doc.root, doc.path, fresh).catch(() => undefined)
  if (!docs.includes(doc)) return now
  const before = aboutOf(doc).helpers
  aboutOf(doc).helpers = now
  if (before && now && before.stamp !== now.stamp && active.value === doc) lintSoon(doc, 0)
  return now
}
/** The names of what may be used once the person says so. */
export const asksFor = computed(() => {
  const h = isCode(seen.value) ? here.value?.helpers : undefined
  if (!h || h.allowed !== undefined) return ''
  return [...new Set([...h.lint, ...(h.format ? [h.format] : [])].filter((x) => !x.missing).map((x) => x.name))].join(' and ')
})
export async function allow(yes: boolean, at = root.value): Promise<void> {
  if (!at) return
  await window.api.codeAllow(at, yes)
  await everywhere()
}
/** Counts the answers to that, here or in another window. */
export const answered = ref(0)
async function everywhere(): Promise<void> {
  answered.value++
  await Promise.all(docs.filter(isCode).map((d) => look(d)))
  for (const d of docs) if (!aboutOf(d).helpers?.allowed) forget(d)
  if (isCode(active.value)) lintSoon(active.value, 0)
}
window.api.onAllowed(() => void everywhere())

// ---- Problems ----

/** What the tools said about a text, with what they would change in it. */
interface Last { version: number; by: Map<ToolId, Problem[]>; timer?: ReturnType<typeof setTimeout>; busy: boolean; again: boolean; waits: boolean }
const last = new Map<string, Last>()
const lastOf = (d: Doc): Last => {
  if (!last.has(d.key)) last.set(d.key, { version: -1, by: new Map(), busy: false, again: false, waits: false })
  return last.get(d.key)!
}
const owner = (id: string): string => `claudus:${id}`

function forget(doc: Doc): void {
  const m = modelOf(doc)
  if (m) for (const id of Object.keys(TOOLS)) monaco.editor.setModelMarkers(m, owner(id), [])
  Object.assign(aboutOf(doc), { failed: [], fixable: false })
  Object.assign(lastOf(doc), { version: -1, by: new Map(), waits: false })
}
function lintSoon(doc: Doc, ms = 500): void {
  const l = lastOf(doc)
  clearTimeout(l.timer)
  l.timer = setTimeout(() => void lint(doc), ms)
}
async function lint(doc: Doc): Promise<void> {
  const m = modelOf(doc)
  const h = aboutOf(doc).helpers
  if (!m || !settings.problems || !h?.allowed || !h.lint.some((x) => !x.missing) || m.getValueLength() > LONG) return
  const l = lastOf(doc)
  // A slow one ends first. Several at once would only take longer.
  if (l.busy) return void (l.again = true)
  l.busy = true
  const version = m.getVersionId()
  try {
    const all = await window.api.codeLint(doc.root, doc.path, m.getValue())
    if (m.isDisposed() || !settings.problems) return
    if (m.getVersionId() !== version) l.again = true
    else show(doc, m, all)
  } catch (e) {
    aboutOf(doc).failed = [message(e)]
  } finally {
    l.busy = false
    if (l.again) {
      l.again = false
      lintSoon(doc)
    }
  }
}
function show(doc: Doc, m: Model, all: Checked[]): void {
  const l = lastOf(doc)
  l.version = m.getVersionId()
  l.waits = all.some((c) => c.waits)
  for (const { by, problems, waits } of all) {
    // What it said about the text before still helps, and the editor moves it along.
    if (waits) continue
    l.by.set(by.id, problems)
    monaco.editor.setModelMarkers(m, owner(by.id), problems.slice(0, 500).map((p) => ({
      startLineNumber: p.line, startColumn: p.column, endLineNumber: p.endLine, endColumn: p.endColumn, message: p.message, source: by.name,
      severity: { error: ERROR, warning: WARNING, info: INFO }[p.level],
      ...(p.rule ? { code: p.url ? { value: p.rule, target: monaco.Uri.parse(p.url) } : p.rule } : {})
    })))
  }
  Object.assign(aboutOf(doc), {
    failed: all.filter((c) => c.failed).map((c) => `${c.by.name} could not check this file: ${c.failed}`),
    // Biome does not say which ones it can fix.
    fixable: all.some((c) => c.problems.some((p) => p.fix || (c.by.id === 'biome' && p.rule))),
    styles: all.some((c) => c.styles)
  })
}

const rangeOf = (e: Edit): monaco.IRange => ({ startLineNumber: e.line, startColumn: e.column, endLineNumber: e.endLine, endColumn: e.endColumn })
/** Text at the end of a line that is not part of the file. */
const beside = (line: number, m: Model, content: string, kind: string): monaco.editor.IModelDeltaDecoration => {
  const column = m.getLineMaxColumn(line)
  return {
    range: { startLineNumber: line, startColumn: column, endLineNumber: line, endColumn: column },
    // The space is a part of it, or else an underline before it would go on until the text.
    options: { showIfCollapsed: true, after: { content: `\u00a0\u00a0\u00a0\u00a0${content}`, inlineClassName: `beside ${kind}`, inlineClassNameAffectsLetterSpacing: true, cursorStops: monaco.editor.InjectedTextCursorStops.None } }
  }
}
const short = (text: string, most = 140): string => {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > most ? `${flat.slice(0, most - 1)}…` : flat
}

const drawn = new Map<string, string[]>()
/** The lines with a message at their end. */
const marked = new Map<string, Set<number>>()
function draw(doc: Doc, m: Model): void {
  const all = monaco.editor.getModelMarkers({ resource: m.uri }).filter((x) => x.severity >= INFO)
  // Where the code can't be read, everyone says so.
  const own = all.some((x) => !x.owner.startsWith('claudus:') && x.severity === ERROR)
  const list = all.filter((x) => !(own && x.owner.startsWith('claudus:') && !x.code)).sort((a, b) => a.startLineNumber - b.startLineNumber || b.severity - a.severity || a.startColumn - b.startColumn)
  aboutOf(doc).problems = list.map((x) => ({
    line: x.startLineNumber, column: x.startColumn, level: x.severity === ERROR ? 'error' : x.severity === WARNING ? 'warning' : 'info',
    message: x.message, rule: typeof x.code === 'string' ? x.code : x.code?.value ?? '', by: x.source && x.owner.startsWith('claudus:') ? x.source : ''
  }))
  const lines = new Map<number, typeof list>()
  if (settings.problems) for (const x of list) if (x.startLineNumber <= m.getLineCount()) lines.set(x.startLineNumber, [...(lines.get(x.startLineNumber) ?? []), x])
  marked.set(doc.key, new Set(lines.keys()))
  drawn.set(doc.key, m.deltaDecorations(drawn.get(doc.key) ?? [], [...lines].map(([line, [x, ...more]]) =>
    beside(line, m, `${short(x.message)}${more.length ? `  +${more.length}` : ''}`, x.severity === ERROR ? 'error' : x.severity === WARNING ? 'warning' : 'info'))))
}
monaco.editor.onDidChangeMarkers((uris) => {
  const changed = new Set(uris.map(String))
  for (const d of docs) {
    const m = modelOf(d)
    if (m && changed.has(m.uri.toString())) draw(d, m)
  }
})

/** Goes there, and the editor gets the keyboard. */
export function goTo(p: { line: number; column: number }): void {
  const e = editorRef.value
  if (!e) return
  e.setPosition({ lineNumber: p.line, column: p.column })
  e.revealLineInCenterIfOutsideViewport(p.line)
  e.focus()
}
export function nextProblem(by: 1 | -1): void {
  if (!seen.value?.text || !editorRef.value) return toast('Open a file first.')
  if (!here.value?.problems.length) return toast(here.value?.failed[0] ?? 'There are no problems in this file.')
  editorRef.value.focus()
  void editorRef.value.getAction(by > 0 ? 'editor.action.marker.next' : 'editor.action.marker.prev')?.run()
}
export function quickFix(): void {
  if (!seen.value?.text || !editorRef.value) return toast('Open a file first.')
  editorRef.value.focus()
  editorRef.value.trigger('claudus', 'editor.action.quickFix', undefined)
}

// ---- Solving them ----

const PLACE = { language: '*', scheme: 'work' }
monaco.languages.registerCodeActionProvider(PLACE, {
  provideCodeActions(m, range, context) {
    const doc = docOf(m)
    const actions: monaco.languages.CodeAction[] = []
    const l = doc && lastOf(doc)
    const edit = (edits: Edit[]): monaco.languages.WorkspaceEdit =>
      ({ edits: edits.map((e) => ({ resource: m.uri, versionId: m.getVersionId(), textEdit: { range: rangeOf(e), text: e.text } })) })
    // It is about the text as it was looked at, and would else change the wrong place.
    if (doc && l?.version === m.getVersionId()) {
      for (const p of [...l.by.values()].flat()) {
        if (!monaco.Range.areIntersectingOrTouching(rangeOf({ ...p, text: '' }), range)) continue
        if (p.fix) actions.push({ title: `Fix: ${short(p.message, 90)}`, kind: 'quickfix', isPreferred: true, edit: edit(p.fix) })
        for (const w of p.ways ?? []) actions.push({ title: short(w.title, 90), kind: 'quickfix', edit: edit(w.edits) })
      }
    }
    if (doc && context.markers.length) {
      if (aboutOf(doc).fixable) actions.push({ title: 'Fix what can be fixed in this file', kind: 'quickfix', command: { id: 'claudus.fix-all', title: '' } })
      const lines = new Set(context.markers.map((x) => x.startLineNumber))
      actions.push({ title: 'Ask Claude to fix this', kind: 'quickfix', command: { id: 'claudus.ask-fix', title: '', arguments: [[...lines]] } })
    }
    return { actions, dispose() {} }
  }
}, { providedCodeActionKinds: ['quickfix'] })
monaco.editor.registerCommand('claudus.fix-all', () => void fixProblems())
monaco.editor.registerCommand('claudus.ask-fix', (_, lines: number[]) => askToFix(lines))

/** Files keep the line endings they have. Some tools answer with others. */
const sameEnds = (m: Model, text: string): string => text.replace(/\r?\n/g, m.getEOL())
/** Puts the new text in, so that undo takes one step back and the cursor stays where it is. */
let given: { model: Model; text: string } | undefined
async function put(m: Model, text: string): Promise<void> {
  if (text === m.getValue()) return
  const e = editorRef.value
  const format = e?.getModel() === m ? e.getAction('editor.action.formatDocument') : null
  if (format?.isSupported()) {
    given = { model: m, text }
    await format.run()
    given = undefined
    if (m.getValue() === text) return
  }
  const old = m.getValue()
  let a = 0
  while (a < old.length && a < text.length && old[a] === text[a]) a++
  let z = 0
  while (z < old.length - a && z < text.length - a && old[old.length - 1 - z] === text[text.length - 1 - z]) z++
  m.pushStackElement()
  m.pushEditOperations([], [{ range: monaco.Range.fromPositions(m.getPositionAt(a), m.getPositionAt(old.length - z)), text: text.slice(a, text.length - z) }], () => null)
  m.pushStackElement()
}

const names = (list: { by: string }[]): string => [...new Set(list.map((p) => p.by).filter(Boolean))].join(' and ')
export async function fixProblems(): Promise<void> {
  const doc = seen.value
  const m = doc && modelOf(doc)
  if (!isCode(doc) || !m) return toast('Open a file first.')
  const a = aboutOf(doc)
  if (!a.problems.length) return toast(a.failed[0] ?? 'There are no problems in this file.')
  const ask = { label: 'Ask Claude', run: () => askToFix() }
  if (!a.fixable) return toast('These can\'t be fixed automatically.', ask)
  const version = m.getVersionId()
  try {
    const now = await window.api.codeFix(doc.root, doc.path, m.getValue())
    if (m.isDisposed()) return
    now.text = sameEnds(m, now.text)
    if (m.getVersionId() !== version) return toast('The file changed meanwhile, so nothing was fixed. Try again.')
    if (now.text === m.getValue()) return toast(now.failed ?? `${now.by} can't fix these by itself.`, ask)
    await put(m, now.text)
    lintSoon(doc, 0)
    toast(`${now.by} fixed what it can. Save to keep it.`)
  } catch (e) {
    toast(message(e))
  }
}

const listOf = (all: { line: number; message: string; rule: string }[]): string =>
  all.slice(0, 20).map((p) => `- ${inWords({ ...p, column: 1, endLine: p.line, endColumn: 1, level: 'error', rule: p.rule || undefined })}`).join('\n') + (all.length > 20 ? `\n- and ${all.length - 20} more` : '')
/** Writes the problems into the message: those of these lines, of the selected ones, or all of them. */
export function askToFix(lines?: number[]): void {
  const doc = seen.value
  const all = (doc?.text && aboutOf(doc).problems) || []
  const s = editorRef.value?.getSelection()
  const some = lines ? all.filter((p) => lines.includes(p.line)) : s && !s.isEmpty() ? all.filter((p) => p.line >= s.startLineNumber && p.line <= s.endLineNumber) : all
  if (!some.length) return askAbout(ASKS.find(([id]) => id === 'fix')![2])
  const one = some.length === 1
  askAbout(`${names(some) || 'The editor'} ${names(some).includes(' and ') ? 'find' : 'finds'} ${one ? 'this problem' : 'these problems'}:\n${listOf(some)}\n\nFix ${one ? 'it' : 'them'}.`)
}

// ---- Format ----

export interface Way { name: string; missing?: 'packages' | 'program' }
/** What formats the file on screen. */
export const formatter = computed<Way | null>(() => {
  const doc = seen.value
  if (!isCode(doc) || !doc.code) return null
  const a = aboutOf(doc)
  if (a.helpers?.format) return a.helpers.format
  if (a.styles) return { name: 'ESLint' }
  const m = modelOf(doc)
  return m && ownFormatter(m) ? { name: '' } : null
})
const WISH: [RegExp, string][] = [[/\.pyi?$/i, 'Ruff'], [TOOLS.prettier.files, 'Prettier']]
const add = (name: string): string => `Add ${name} to this project. Install it, and write its settings so that they match how the code looks now. Don't format the existing files yet, and tell me how many of them would change.`

/** The text in the shape the project wants. Nothing when there is nothing to do, and then it says why. */
async function shape(doc: Doc, m: Model): Promise<string | monaco.languages.TextEdit[] | null> {
  const h = await look(doc, true)
  const f = h?.format
  if (f?.missing === 'packages') {
    const task = installer.value
    toast(`This project uses ${f.name}, but its packages are not installed.`, task && { label: 'Install them', run: () => start(task) })
    return null
  }
  if (f?.missing) return toast(`This project uses ${f.name}, which was not found on this computer.`, { label: `Get ${f.name}`, run: () => void window.api.openLink(f.get) }), null
  const own = ownFormatter(m)
  if (f && !h.allowed) {
    toast(`${f.name} is a part of this project, so it needs your OK first.`, { label: 'Use it', run: () => void allow(true, doc.root).then(format) })
    return null
  }
  if (f || (h?.allowed && aboutOf(doc).styles)) {
    const now = await window.api.codeFormat(doc.root, doc.path, m.getValue())
    if (now.failed) return toast(`${now.by} could not format this file: ${now.failed}`), null
    const text = sameEnds(m, now.text)
    toast(text === m.getValue() ? `${now.by} finds nothing to change.` : `Formatted with ${now.by}.`)
    return text
  }
  const wish = WISH.find(([files]) => files.test(doc.path.split('/').pop()!))?.[1]
  const ask = wish ? { label: `Let Claude add ${wish}`, run: () => propose(add(wish)) } : undefined
  if (!own) return toast('This project has nothing that formats this kind of file.', ask), null
  const { tabSize, insertSpaces } = m.getOptions()
  const edits = await own.provideDocumentRangeFormattingEdits(m, m.getFullModelRange(), { tabSize, insertSpaces }, new monaco.CancellationTokenSource().token)
  toast(edits?.length ? 'Formatted the way of this editor, because the project has no formatter.' : 'Nothing to change.', edits?.length ? ask : undefined)
  return edits ?? null
}
// It is in the menu of the editor for every file, and not only for the languages that the editor knows.
formatWith(PLACE, {
  async provideDocumentFormattingEdits(m) {
    if (given?.model === m) return [{ range: m.getFullModelRange(), text: given.text }]
    const doc = docOf(m)
    if (!isCode(doc ?? null)) return null
    const now = await shape(doc!, m).catch((e) => (toast(message(e)), null))
    return typeof now === 'string' ? [{ range: m.getFullModelRange(), text: now }] : now
  }
})
export async function format(): Promise<void> {
  const doc = seen.value
  const m = doc && modelOf(doc)
  if (!m || !isCode(doc)) return toast(doc ? 'This file can only be read here.' : 'Open a file first.')
  if (!doc.code) return toast('Switch to its text first.')
  const version = m.getVersionId()
  const now = await shape(doc, m).catch((e) => (toast(message(e)), null))
  if (now === null || m.isDisposed()) return
  if (m.getVersionId() !== version) return toast('The file changed meanwhile, so it was not formatted. Try again.')
  if (typeof now === 'string') return put(m, now)
  m.pushStackElement()
  m.pushEditOperations([], now.map((e) => ({ range: e.range, text: e.text })), () => null)
  m.pushStackElement()
}

const SLOW = 4000
before.save = async (doc) => {
  const m = modelOf(doc)
  const a = aboutOf(doc)
  if (!settings.formatOnSave || !m || !a.helpers?.allowed || !(a.helpers.format ? !a.helpers.format.missing : a.styles)) return
  const version = m.getVersionId()
  const late = new Promise<null>((r) => setTimeout(() => r(null), SLOW))
  const now = await Promise.race([window.api.codeFormat(doc.root, doc.path, m.getValue()).catch((e) => ({ text: '', by: '', failed: message(e), broken: undefined })), late])
  if (!now) return toast('Saved without formatting, because that took too long.')
  // Half written code can't be formatted. The editor shows where it stops.
  if (now.failed) return void (now.broken || toast(`Saved without formatting: ${now.failed}`))
  if (!m.isDisposed() && m.getVersionId() === version) await put(m, sameEnds(m, now.text))
}

// ---- TODO, and who changed a line ----

/** Only where a comment begins before it, or in a list of tasks. */
const TODO = /(?:\/\/|\/\*|^\s*\*|#|<!--|--|;|%|^\s*[-*] ).*?\b(TODO|FIXME|HACK|XXX)\b/
const todos = new Map<string, string[]>()
function drawTodos(doc: Doc): void {
  const m = modelOf(doc)
  if (!m) return
  const found = settings.todos && m.getValueLength() <= LONG ? m.findMatches('\\b(TODO|FIXME|HACK|XXX)\\b', false, true, true, null, false, 2000) : []
  todos.set(doc.key, m.deltaDecorations(todos.get(doc.key) ?? [], found.filter((f) => TODO.test(m.getLineContent(f.range.startLineNumber))).map((f) => ({
    range: f.range, options: { inlineClassName: 'todo', overviewRuler: { color: '#b3a4f299', position: monaco.editor.OverviewRulerLane.Center } }
  }))))
}

const DAY = 86_400_000
const since = (t: number): string => {
  const days = Math.floor((Date.now() - t) / DAY)
  const said = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'} ago`
  if (Date.now() - t < 3_600_000) return 'just now'
  if (!days) return said(Math.floor((Date.now() - t) / 3_600_000), 'hour')
  return days < 31 ? said(days, 'day') : days < 365 ? said(Math.floor(days / 30.4), 'month') : said(Math.floor(days / 365), 'year')
}
export const blameText = (b: Blame): string => (b.commit ? `${b.you ? 'You' : b.who}, ${since(b.at)} · ${b.what}` : 'Not committed yet')
let blamed: { m: Model; ids: string[]; line: number } | undefined
let blameTimer: ReturnType<typeof setTimeout> | undefined
function noBlame(): void {
  clearTimeout(blameTimer)
  if (blamed && !blamed.m.isDisposed()) blamed.m.deltaDecorations(blamed.ids, [])
  blamed = undefined
}
/** Once the cursor rests. fresh: the text changed, so the line can have someone else now. */
function blameSoon(fresh = false): void {
  const e = editorRef.value
  const line = e?.getPosition()?.lineNumber
  if (!fresh && blamed && e?.getModel() === blamed.m && blamed.line === line) return
  noBlame()
  if (!settings.blame || !e || !line) return
  blameTimer = setTimeout(async () => {
    const m = e.getModel()
    const doc = m && docOf(m)
    if (!m || !isCode(doc ?? null) || !e.hasTextFocus() || m.getValueLength() > LONG || !m.getLineContent(line).trim() || marked.get(doc!.key)?.has(line)) return
    const version = m.getVersionId()
    const b = await window.api.blame(doc!.root, doc!.path, line, m.getValue()).catch(() => null)
    if (!b || m.isDisposed() || m.getVersionId() !== version || editorRef.value?.getModel() !== m || e.getPosition()?.lineNumber !== line || blamed) return
    blamed = { m, line, ids: m.deltaDecorations([], [beside(line, m, short(blameText(b), 100), 'who')]) }
  }, 350)
}
let listening: monaco.IDisposable[] = []
watch(editorRef, (e) => {
  listening.forEach((x) => x.dispose())
  noBlame()
  listening = e ? [e.onDidChangeCursorPosition(() => blameSoon()), e.onDidFocusEditorText(() => blameSoon()), e.onDidChangeModelContent(() => blameSoon(true))] : []
}, { flush: 'sync' })

/** One of these switches, with a word about it. */
export function flip(key: 'blame' | 'map', on: string, off: string): void {
  void change({ [key]: !settings[key] })
  toast(settings[key] ? on : off)
}

// ---- When ----

const known = new Set<string>()
async function begin(doc: Doc): Promise<void> {
  const m = modelOf(doc)
  if (!m || !doc.text) return
  if (!known.has(doc.key)) {
    known.add(doc.key)
    let soon: ReturnType<typeof setTimeout> | undefined
    m.onDidChangeContent(() => {
      if (active.value === doc) lintSoon(doc)
      clearTimeout(soon)
      soon = setTimeout(() => drawTodos(doc), 300)
    })
    m.onWillDispose(() => {
      clearTimeout(soon)
      // It is open again already.
      if (models.has(doc.key)) return
      clearTimeout(last.get(doc.key)?.timer)
      for (const x of [last, drawn, marked, todos]) x.delete(doc.key)
      known.delete(doc.key)
      delete about[doc.key]
    })
    drawTodos(doc)
  }
  if (!isCode(doc)) return
  await look(doc)
  // It can have changed while another file was on screen, and so can the settings of the tools.
  if (active.value === doc) lintSoon(doc, 0)
}
watch(active, (d) => { if (d) void begin(d) }, { immediate: true, flush: 'post' })
// Some only see what is saved.
watch(() => active.value?.dirty, (dirty) => { const d = active.value; if (d && !dirty && lastOf(d).waits) lintSoon(d, 0) })
// Its packages can have been installed meanwhile, or its settings changed, by Claude too.
const again = (): void => { if (isCode(active.value)) void look(active.value).then(() => { if (isCode(active.value)) lintSoon(active.value, 300) }) }
addEventListener('focus', again)
watch(() => state.git.changes, again)
// Git does not say when a changed file changes once more. This only looks at dates.
setInterval(() => { if (document.hasFocus() && isCode(active.value) && aboutOf(active.value).helpers?.allowed) void look(active.value) }, 3000)
watch(() => settings.problems, (on) => {
  for (const d of docs) {
    const m = modelOf(d)
    if (!on) forget(d)
    if (m) draw(d, m)
  }
  if (on && isCode(active.value)) lintSoon(active.value, 0)
})
watch(() => settings.todos, () => docs.forEach(drawTodos))
watch(() => settings.blame, () => blameSoon(true))
