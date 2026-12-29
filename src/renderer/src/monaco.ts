import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker'
import CssWorker from 'monaco-editor/language/css/css.worker.js?worker'
import HtmlWorker from 'monaco-editor/language/html/html.worker.js?worker'
import JsonWorker from 'monaco-editor/language/json/json.worker.js?worker'
import TsWorker from 'monaco-editor/language/typescript/ts.worker.js?worker'
import { watch } from 'vue'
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
  bracketPairColorization: { enabled: false },
  scrollBeyondLastLine: false,
  smoothScrolling: false,
  renderLineHighlight: 'line',
  padding: { top: 10, bottom: 10 },
  automaticLayout: true,
  overviewRulerBorder: false,
  stickyScroll: { enabled: false },
  fixedOverflowWidgets: true
}

export { monaco }
