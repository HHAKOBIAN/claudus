import { describe, expect, it } from 'vitest'
import { fromEditor, parseLoose } from '../src/shared/editor-theme'
import { contrast, luminance } from '../src/shared/theme'

describe('files of VS Code', () => {
  it('may have comments and commas too many', () => {
    expect(parseLoose('\uFEFF{\n  // the editor\n  "a": "http://x/*y*/", /* b\n */ "b": [1, 2,],\n  "c": "say \\"// no\\", }",\n}')).toEqual({ a: 'http://x/*y*/', b: [1, 2], c: 'say "// no", }' })
    expect(() => parseLoose('{ "a": }')).toThrow()
  })
})
describe('a theme of VS Code', () => {
  const night = {
    colors: { 'editor.background': '#16191d', 'editor.foreground': '#abb2bf', 'sideBar.background': '#101215', 'button.background': '#404754', 'activityBarBadge.background': '#4d78cc', 'list.hoverBackground': '#fff1', 'terminal.ansiRed': '#e05561', 'panel.border': '#ffffff20' },
    tokenColors: [
      { scope: 'keyword', settings: { foreground: '#111111' } },
      { scope: ['keyword.control', 'storage'], settings: { foreground: '#c678dd' } },
      { scope: 'string, entity.name.tag', settings: { foreground: '#98c379' } },
      { scope: 'source.css keyword.control', settings: { foreground: '#ff0000' } },
      { scope: 'comment', settings: { fontStyle: 'italic' } },
      { scope: 'comment.line.double-slash', settings: { foreground: '#00ff00' } },
      { settings: { foreground: '#0000ff' } }, 'broken', null
    ]
  }
  it('keeps its colors', () => {
    const t = fromEditor('  Night  ', 'vs-dark', night)
    expect(t).toMatchObject({ name: 'Night', type: 'dark', colors: { panel: '#16191d', window: '#101215', text: '#abb2bf', red: '#e05561' } })
    // A gray button is no color for links and focus. The badge has one, made a little lighter to be read.
    expect(t.colors.accent).toMatch(/^#[56]/)
    // Colors with transparency look like they do there, on the background.
    expect(t.colors.hover).toBe('#26282c')
    expect(t.colors.line).toBe('#333639')
  })
  it('colors code by the rule that names a part most exactly', () => {
    const { code } = fromEditor('Night', 'vs-dark', night)
    expect(code).toMatchObject({ keyword: '#c678dd', string: '#98c379', tag: '#98c379', name: '#abb2bf' })
    expect(code).not.toHaveProperty('comment')
    expect(code).not.toHaveProperty('type')
  })
  it('can be read, whatever is in the file', () => {
    const odd = [
      ['vs-dark', {}], ['vs', {}], ['hc-black', {}], ['hc-light', {}], ['undefined', { colors: 'x', tokenColors: 'y' }],
      ['vs-dark', { colors: { 'editor.background': '#222222', 'editor.foreground': '#282828', 'list.activeSelectionBackground': '#ffffff', 'terminal.ansiGreen': '#003300' }, tokenColors: [{ scope: 'keyword', settings: { foreground: '#222' } }] }],
      ['vs', { colors: { 'editor.background': '#fffef0', 'editor.foreground': '#dddddd', 'button.background': '#ffff00', 'sideBar.background': 'red' }, tokenColors: [{ scope: 'string', settings: { foreground: '#ffff0080' } }] }]
    ] as const
    for (const [kind, raw] of odd) {
      const { type, colors: c, code } = fromEditor('T', kind, raw)
      for (const back of [c.panel, c.raised, c.selected]) {
        expect(contrast(c.text, back), kind).toBeGreaterThan(4.5)
        expect(contrast(c.dim, back), kind).toBeGreaterThan(3.5)
      }
      for (const k of ['needs', 'red', 'green', 'accent'] as const) expect(contrast(c[k], c.panel), `${kind} ${k}`).toBeGreaterThan(4.4)
      for (const v of [...Object.values(c), ...Object.values(code!)]) expect(v).toMatch(/^#[0-9a-f]{6}$/)
      expect(luminance(c.panel) > 0.5).toBe(type === 'light')
    }
  })
})
