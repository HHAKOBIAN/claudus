import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker'
import CssWorker from 'monaco-editor/language/css/css.worker.js?worker'
import HtmlWorker from 'monaco-editor/language/html/html.worker.js?worker'
import JsonWorker from 'monaco-editor/language/json/json.worker.js?worker'
import TsWorker from 'monaco-editor/language/typescript/ts.worker.js?worker'
import { shallowReactive, watch } from 'vue'
import { settings, theme } from './settings'
import { editorTheme } from './theme'

self.MonacoEnvironment = {
  getWorker(_id, label) {
    if (label === 'typescript' || label === 'javascript') return new TsWorker()
    if (label === 'json') return new JsonWorker()
    if (label === 'css' || label === 'scss' || label === 'less') return new CssWorker()
    if (label === 'html' || label === 'handlebars' || label === 'razor') return new HtmlWorker()
    return new EditorWorker()
  }
}

watch(theme, (t) => {
  monaco.editor.defineTheme('claudus', editorTheme(t))
  monaco.editor.setTheme('claudus')
}, { immediate: true })
monaco.languages.register({ id: 'html', extensions: ['.vue', '.svelte'] })

type Formatter = monaco.languages.DocumentRangeFormattingEditProvider
// The editor loads a language when the first file in it opens, so they come a little later.
const formatters = shallowReactive(new Map<string, Formatter>())
/**
 * The editor can format some languages itself, in its own way. What the project uses comes first, so these are kept for when
 * there is nothing else. code.ts asks for them.
 */
export const ownFormatter = (model: monaco.editor.ITextModel): Formatter | undefined =>
  (/\.(vue|svelte)$/.test(model.uri.path) ? undefined : formatters.get(model.getLanguageId()))
const { registerDocumentRangeFormattingEditProvider: register, registerDocumentFormattingEditProvider: registerAll } = monaco.languages
Object.assign(monaco.languages, {
  registerDocumentRangeFormattingEditProvider: (language: monaco.languages.LanguageSelector, by: Formatter) => {
    if (typeof language === 'string') formatters.set(language, by)
    return register(language, by)
  },
  // The same again, for a whole file.
  registerDocumentFormattingEditProvider: () => ({ dispose() {} })
})
export const formatWith = registerAll

// Tailwind and others add rules of their own.
for (const d of [monaco.css.cssDefaults, monaco.css.scssDefaults, monaco.css.lessDefaults]) d.setOptions({ ...d.options, lint: Object.assign({}, d.options.lint, { unknownAtRules: 'ignore' }) })
// Cmd+. and Ctrl+. are not for this here. Claudus has its own keys for it.
monaco.editor.addKeybindingRules([{ keybinding: monaco.KeyMod.CtrlCmd | monaco.KeyCode.Period, command: '-editor.action.quickFix' }])

// Only open files are loaded, so type errors about imports would be wrong. Keep syntax errors.
for (const d of [monaco.typescript.typescriptDefaults, monaco.typescript.javascriptDefaults]) {
  d.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: false })
  d.setCompilerOptions({ allowJs: true, allowNonTsExtensions: true, jsx: monaco.typescript.JsxEmit.Preserve, target: monaco.typescript.ScriptTarget.ESNext })
}

// Someone clicked it in a file, so it opens like every other link.
monaco.editor.registerLinkOpener({
  open(uri) {
    if (!/^https?$/.test(uri.scheme)) return false
    void window.api.openLink(uri.toString(true))
    return true
  }
})

/** Line height follows the text size at the same proportion. */
export const textSize = (): { fontSize: number; lineHeight: number } =>
  ({ fontSize: settings.codeSize, lineHeight: Math.round(settings.codeSize * 1.6) })

export const editorOptions: monaco.editor.IEditorOptions & monaco.editor.IGlobalEditorOptions = {
  fontFamily: "'JetBrains Mono', monospace",
  fontLigatures: true,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  smoothScrolling: false,
  renderLineHighlight: 'line',
  padding: { top: 10, bottom: 10 },
  automaticLayout: true,
  overviewRulerBorder: false,
  stickyScroll: { enabled: false },
  fixedOverflowWidgets: true,
  // It would cover the code. The message behind the line and the menu at the top say enough.
  lightbulb: { enabled: monaco.editor.ShowLightbulbIconMode.Off }
}

/** What makes code easier to read. A comparison is short enough without the last two. */
export const reading = (whole: boolean): monaco.editor.IEditorOptions & monaco.editor.IGlobalEditorOptions => ({
  bracketPairColorization: { enabled: settings.brackets },
  guides: { bracketPairs: settings.brackets ? 'active' : false },
  stickyScroll: { enabled: whole && settings.sticky, maxLineCount: 4 },
  minimap: { enabled: whole && settings.map, renderCharacters: false, maxColumn: 90 }
})

// The color of brackets belongs to the text, and not to the editor that shows it.
const color = (m: monaco.editor.ITextModel): void => m.updateOptions({ bracketColorizationOptions: { enabled: settings.brackets, independentColorPoolPerBracketType: false } })
monaco.editor.onDidCreateModel(color)
watch(() => settings.brackets, () => monaco.editor.getModels().forEach(color))

export { monaco }
