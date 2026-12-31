import type { ITheme } from '@xterm/xterm'
import type * as Monaco from 'monaco-editor'
import { codeColors, type Theme } from '../../shared/theme'

/** Turns the app's palette (shared/theme.ts) into what the terminal and the editor expect. */
export function terminalTheme({ colors: c, type }: Theme): ITheme {
  const dark = type === 'dark'
  return {
    background: c.panel, foreground: c.text, cursor: c.text, cursorAccent: c.panel, selectionBackground: `${c.accent}55`,
    black: dark ? c.line : c.strong, red: c.red, green: c.green, yellow: c.yellow, blue: c.blue, magenta: c.magenta, cyan: c.cyan,
    white: dark ? c.text : c.dim,
    brightBlack: c.faint, brightRed: c.red, brightGreen: c.green, brightYellow: c.yellow, brightBlue: c.blue,
    brightMagenta: c.magenta, brightCyan: c.cyan, brightWhite: dark ? c.strong : c.text
  }
}

export function editorTheme(theme: Theme): Monaco.editor.IStandaloneThemeData {
  const { colors: c, type } = theme
  const code = codeColors(theme)
  const rule = (color: string, ...tokens: string[]): Monaco.editor.ITokenThemeRule[] =>
    tokens.map((token) => ({ token, foreground: color.slice(1) }))
  return {
    base: type === 'dark' ? 'vs-dark' : 'vs',
    inherit: true,
    rules: [
      ...rule(c.text, ''),
      ...rule(code.name, 'identifier'),
      ...rule(code.comment, 'comment'),
      ...rule(code.keyword, 'keyword'),
      ...rule(code.string, 'string', 'attribute.value', 'string.value.json'),
      ...rule(code.escape, 'string.escape', 'regexp'),
      ...rule(code.attribute, 'attribute.name'),
      ...rule(code.number, 'number'),
      ...rule(code.type, 'type', 'type.identifier', 'string.key.json'),
      ...rule(code.tag, 'tag'),
      ...rule(c.violet, 'metatag', 'annotation', 'variable'),
      ...rule(code.punctuation, 'delimiter')
    ],
    colors: {
      'editor.background': c.panel,
      'editor.foreground': c.text,
      'editorCursor.foreground': c.text,
      'editorLineNumber.foreground': `${c.faint}b0`,
      'editorLineNumber.activeForeground': c.dim,
      'editor.lineHighlightBackground': c.hover,
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': `${c.accent}48`,
      ...Object.fromEntries([c.yellow, c.magenta, c.blue].flatMap((color, i) => [i + 1, i + 4].map((n) => [`editorBracketHighlight.foreground${n}`, color]))),
      'editorBracketHighlight.unexpectedBracket.foreground': c.red,
      'editorError.foreground': c.red,
      'editorWarning.foreground': c.needs,
      'editorInfo.foreground': c.blue,
      'editorOverviewRuler.errorForeground': c.red,
      'editorOverviewRuler.warningForeground': c.needs,
      'editorOverviewRuler.infoForeground': c.blue,
      'editorStickyScroll.background': c.panel,
      'editorStickyScrollHover.background': c.hover,
      'editorStickyScroll.border': c.line,
      'editorStickyScroll.shadow': '#00000033',
      'minimap.background': c.panel,
      'editorMarkerNavigation.background': c.raised,
      'editorMarkerNavigationError.background': c.red,
      'editorMarkerNavigationWarning.background': c.needs,
      'editorMarkerNavigationInfo.background': c.blue,
      'textLink.foreground': c.blue,
      'textLink.activeForeground': c.blue,
      'menu.background': c.raised,
      'menu.foreground': c.text,
      'menu.selectionBackground': c.selected,
      'menu.selectionForeground': c.strong,
      'menu.separatorBackground': c.line,
      'list.hoverBackground': c.selected,
      'list.hoverForeground': c.strong,
      'editorIndentGuide.background1': c.line,
      'editorIndentGuide.activeBackground1': c.faint,
      'editorWidget.background': c.raised,
      'editorWidget.border': c.line,
      'editorGutter.background': c.panel,
      'diffEditor.insertedLineBackground': `${c.green}1f`,
      'diffEditor.insertedTextBackground': `${c.green}30`,
      'diffEditor.removedLineBackground': `${c.red}1f`,
      'diffEditor.removedTextBackground': `${c.red}30`,
      'scrollbarSlider.background': `${c.faint}33`,
      'scrollbarSlider.hoverBackground': `${c.faint}55`,
      'focusBorder': '#00000000'
    }
  }
}
