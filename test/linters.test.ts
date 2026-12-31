import { describe, expect, it } from 'vitest'
import { biomeProblems, editionOf, eslintProblems, formatError, inWords, isStyle, parseLoose, places, ruffProblems, TOOLS, toolsFor, usedIn, type Folder } from '../src/shared/linters'

/** A file with text says something about the tools, one without only exists. */
const folder = (files: Record<string, string | object | null>): Folder => ({
  names: Object.keys(files),
  text: Object.fromEntries(Object.entries(files).filter(([, v]) => v !== null).map(([n, v]) => [n, typeof v === 'string' ? v : JSON.stringify(v)]))
})
const uses = (files: Parameters<typeof folder>[0]): string[] => usedIn(folder(files)).map((u) => `${u.id}:${u.format ? 'f' : ''}${u.lint ? 'l' : ''}`)
const at = (dir: string, files: Parameters<typeof folder>[0]) => ({ dir, uses: usedIn(folder(files)), home: 'package.json' in files })
const picks = (file: string, ...above: ReturnType<typeof at>[]): string => {
  const { format, lint } = toolsFor(file, above)
  return `${format ? `${format.use.id}@${format.dir}` : '-'} ${lint.map((l) => `${l.use.id}@${l.dir}`).join(',') || '-'}`
}

describe('which tools a project uses', () => {
  it('knows them by their settings', () => {
    for (const n of ['eslint.config.js', 'eslint.config.mjs', 'eslint.config.ts', '.eslintrc', '.eslintrc.json', '.eslintrc.cjs', '.eslintrc.yml']) expect(uses({ [n]: null }), n).toEqual(['eslint:l'])
    for (const n of ['.prettierrc', '.prettierrc.json', '.prettierrc.toml', 'prettier.config.js', '.prettierrc.mjs']) expect(uses({ [n]: null }), n).toEqual(['prettier:f'])
    expect(uses({ 'package.json': { eslintConfig: {}, prettier: {} } })).toEqual(['eslint:l', 'prettier:f'])
    expect(uses({ 'biome.json': '{}' })).toEqual(['biome:fl'])
    expect(uses({ 'ruff.toml': null })).toEqual(['ruff:fl'])
    expect(uses({ 'pyproject.toml': '[project]\nname = "x"\n[tool.ruff.lint]\nselect = ["E"]\n' })).toEqual(['ruff:fl'])
    expect(uses({ 'Cargo.toml': '[package]' })).toEqual(['rustfmt:f'])
    expect(uses({ 'go.mod': null })).toEqual(['gofmt:f'])
  })
  it('knows them by the list of packages', () => {
    expect(uses({ 'package.json': { devDependencies: { prettier: '3' } } })).toEqual(['prettier:f'])
    // Without settings, ESLint only says that it has none.
    expect(uses({ 'package.json': { devDependencies: { eslint: '9' } } })).toEqual([])
    expect(uses({ 'pyproject.toml': '[dependency-groups]\ndev = ["pytest", "ruff>=0.5"]\n' })).toEqual(['ruff:fl'])
    expect(uses({ 'pyproject.toml': '[tool.poetry.dev-dependencies]\nblack = "^24"\n' })).toEqual(['black:f'])
    expect(uses({ 'requirements-dev.txt': 'pytest\nruff==0.5.0\n' })).toEqual(['ruff:fl'])
    expect(uses({ 'requirements.txt': 'black[d]==24\n' })).toEqual(['black:f'])
    expect(uses({ 'requirements.txt': 'ruffian\nnotblack\nblackbox==1\n' })).toEqual([])
    expect(uses({ 'package.json': '{ broken', 'README.md': null })).toEqual([])
    // A name that every object has is not a package.
    expect(uses({ 'package.json': { dependencies: {} } })).toEqual([])
  })
  it('leaves the work to the one that is set up for it', () => {
    expect(uses({ 'biome.jsonc': '{\n  // Prettier does this\n  "formatter": { "enabled": false, },\n}' })).toEqual(['biome:l'])
    expect(uses({ 'biome.json': '{"linter":{"enabled":false}}' })).toEqual(['biome:f'])
    expect(uses({ 'biome.json': '{"linter":{"enabled":false},"formatter":{"enabled":false}}' })).toEqual([])
    expect(uses({ 'pyproject.toml': '[tool.black]\nline-length = 100\n[tool.ruff]\n' })).toEqual(['ruff:l', 'black:f'])
    expect(uses({ 'pyproject.toml': '[tool.black]\n[tool.ruff.format]\nquote-style = "single"\n' })).toEqual(['ruff:fl'])
  })
  it('reads JSON with comments', () => {
    expect(parseLoose('{ "a": "http://x/*y*/", /* b */ "c": [1, 2,], // d\n}')).toEqual({ a: 'http://x/*y*/', c: [1, 2] })
    expect(parseLoose('nothing')).toEqual({})
    expect(parseLoose(undefined)).toEqual({})
  })
})

describe('which of them is for a file', () => {
  const root = at('/p', { 'eslint.config.js': null, '.prettierrc': null, 'package.json': {} })
  it('takes the nearest one', () => {
    expect(picks('a.ts', at('/p/src', {}), root)).toBe('prettier@/p eslint@/p')
    expect(picks('a.ts', at('/p/web', { 'eslint.config.js': null }), root)).toBe('prettier@/p eslint@/p/web')
    expect(picks('a.ts', at('/p/web', { 'biome.json': '{}' }), root)).toBe('biome@/p/web biome@/p/web,eslint@/p')
    expect(picks('a.ts')).toBe('- -')
  })
  it('prefers the formatter with settings', () => {
    expect(picks('a.ts', at('/p', { 'biome.json': '{}', 'package.json': { devDependencies: { prettier: '3' } } }))).toBe('biome@/p biome@/p')
  })
  it('knows what each of them can read', () => {
    expect(picks('a.md', root)).toBe('prettier@/p eslint@/p')
    expect(picks('a.py', root)).toBe('- -')
    expect(picks('photo.png', root)).toBe('- -')
    expect(picks('a.rs', at('/p', { 'Cargo.toml': '' }))).toBe('rustfmt@/p -')
    expect(TOOLS.prettier.files.test('.prettierrc')).toBe(true)
    expect(TOOLS.prettier.files.test('Component.VUE')).toBe(true)
    expect(TOOLS.eslint.files.test('a.py')).toBe(false)
  })
  it('works from the package when a folder only adds rules', () => {
    const pack = at('/p', { '.eslintrc.json': null, 'package.json': {} })
    expect(picks('a.js', at('/p/test', { '.eslintrc': null }), pack)).toBe('- eslint@/p')
    expect(picks('a.js', at('/p/web', { '.eslintrc': null, 'package.json': {} }), pack)).toBe('- eslint@/p/web')
    expect(picks('a.js', at('/p/test', { '.eslintrc': null }), at('/p', {}))).toBe('- eslint@/p/test')
  })
  it('finds the edition of a Rust project', () => {
    expect(editionOf(['[package]\nedition = "2018"'])).toBe('2018')
    expect(editionOf(['[package]\nedition.workspace = true', '[workspace.package]\nedition = "2024"'])).toBe('2024')
    expect(editionOf([''])).toBe('2021')
  })
})

describe('what they answer', () => {
  it('turns offsets into lines and columns', () => {
    const place = places('ab\r\ncd\n\nx')
    expect([0, 2, 4, 6, 7, 8, 9].map(place)).toEqual([[1, 1], [1, 3], [2, 1], [2, 3], [3, 1], [4, 1], [4, 2]])
  })
  it('reads ESLint', () => {
    const text = 'let a = 1\nvar b: any = a\n'
    const [first, second, third] = eslintProblems([
      { ruleId: 'prefer-const', severity: 2, message: "'a' is never reassigned. Use 'const' instead.", line: 1, column: 5, endLine: 1, endColumn: 6, fix: { range: [0, 9], text: 'const a = 1' } },
      { ruleId: '@typescript-eslint/no-explicit-any', severity: 1, message: 'Unexpected any.', line: 2, column: 8, endLine: 2, endColumn: 11, suggestions: [{ desc: 'Use `unknown` instead.', fix: { range: [17, 20], text: 'unknown' } }] },
      { ruleId: null, severity: 2, message: "Parsing error: '}' expected.", line: 2, column: 0 }
    ], text, { 'prefer-const': 'https://eslint.org/docs/latest/rules/prefer-const' })
    expect(first).toEqual({
      line: 1, column: 5, endLine: 1, endColumn: 6, level: 'error', message: "'a' is never reassigned. Use 'const' instead.", rule: 'prefer-const', url: 'https://eslint.org/docs/latest/rules/prefer-const',
      fix: [{ line: 1, column: 1, endLine: 1, endColumn: 10, text: 'const a = 1' }], ways: undefined
    })
    expect(second).toMatchObject({ level: 'warning', fix: undefined, ways: [{ title: 'Use `unknown` instead.', edits: [{ line: 2, column: 8, endLine: 2, endColumn: 11, text: 'unknown' }] }] })
    expect(third).toMatchObject({ line: 2, column: 1, endLine: 2, endColumn: 1, message: "'}' expected.", rule: undefined })
    // Version 8 says this as if it were a problem.
    expect(eslintProblems([{ ruleId: null, severity: 1, message: 'File ignored by default.' }], '')).toEqual([])
    expect(eslintProblems([{ ruleId: null, severity: 1, message: 'Unused eslint-disable directive.', line: 1, column: 1 }], 'x')).toHaveLength(1)
  })
  it('reads Ruff, which counts an emoji once', () => {
    const text = 's = "😀é"; import os\nimport sys, json\n'
    const place = (row: number, column: number) => ({ row, column })
    const all = ruffProblems([
      { code: 'F401', message: '`os` imported but unused', location: place(1, 18), end_location: place(1, 20), url: 'https://docs.astral.sh/ruff/rules/unused-import', fix: { applicability: 'safe', message: 'Remove unused import: `os`', edits: [{ content: '', location: place(1, 11), end_location: place(1, 20) }] } },
      { code: 'F821', message: 'Undefined name `x`', location: place(2, 1), end_location: place(2, 2), fix: null },
      { code: 'invalid-syntax', message: 'Expected an expression', location: null, end_location: null },
      { code: 'B006', message: 'Mutable default', location: place(2, 1), end_location: place(2, 2), fix: { applicability: 'unsafe', message: 'Replace with None', edits: [{ content: 'None', location: place(2, 1), end_location: place(2, 2) }] } },
      { code: 'X1', message: 'Only shown', location: place(2, 1), end_location: place(2, 2), fix: { applicability: 'display', message: 'Look', edits: [] } }
    ], text)
    expect(all[0]).toMatchObject({ line: 1, column: 19, endColumn: 21, level: 'warning', rule: 'F401', fix: [{ line: 1, column: 12, endLine: 1, endColumn: 21, text: '' }] })
    // That is really the import.
    expect(text.slice(all[0].fix![0].column - 1, all[0].fix![0].endColumn - 1)).toBe('import os')
    expect(all.map((p) => p.level)).toEqual(['warning', 'error', 'error', 'warning', 'warning'])
    expect(all[2]).toMatchObject({ line: 1, column: 1, rule: undefined })
    expect(all[3]).toMatchObject({ fix: undefined, ways: [{ title: 'Replace with None (can change what the code does)', edits: [{ text: 'None' }] }] })
    expect(all[4].ways).toBeUndefined()
  })
  it('reads Biome, of now and of before', () => {
    const text = 'const s = "😀é"; debugger\nexport const f = (a: any) => a == s\n'
    const now = biomeProblems([
      { severity: 'error', category: 'lint/suspicious/noDebugger', message: 'This is an unexpected use of the debugger statement.', location: { path: 'src/u.ts', start: { line: 1, column: 17 }, end: { line: 1, column: 25 } } },
      { severity: 'warning', category: 'lint/suspicious/noExplicitAny', message: 'Unexpected any.', location: { path: 'src/u.ts', start: { line: 2, column: 22 }, end: { line: 2, column: 25 } } },
      { severity: 'error', category: 'parse', message: 'Expected something', location: { path: 'src/b.ts', start: { line: 1, column: 1 } } },
      { severity: 'information', category: null, message: 'About nothing', location: { path: null } }
    ], () => text)
    expect([...now.keys()]).toEqual(['src/u.ts', 'src/b.ts'])
    expect(now.get('src/u.ts')![0]).toEqual({
      line: 1, column: 18, endLine: 1, endColumn: 26, level: 'error', message: 'This is an unexpected use of the debugger statement.', rule: 'suspicious/noDebugger', url: 'https://biomejs.dev/linter/rules/no-debugger/'
    })
    expect(now.get('src/b.ts')![0]).toMatchObject({ rule: undefined, url: undefined })
    // Until version 2.3 it counts bytes, and cuts its text in parts.
    const before = biomeProblems([
      { severity: 'error', category: 'lint/suspicious/noDebugger', description: 'This is an unexpected use of the debugger statement.', message: [{ content: 'This is an ' }], location: { path: { file: 'src/u.ts' }, span: [20, 28] } },
      { severity: 'error', category: 'lint/suspicious/noExplicitAny', description: 'Unexpected any.', message: [], location: { path: { file: 'src/u.ts' }, span: [50, 53] } }
    ], () => text).get('src/u.ts')!
    expect(before.map((p) => [p.line, p.column, p.endColumn])).toEqual([[1, 18, 26], [2, 22, 25]])
    expect(before[0].message).toBe('This is an unexpected use of the debugger statement.')
  })
  it('says in one line why something was not formatted', () => {
    expect(formatError('prettier', "[error] src/b.ts: SyntaxError: '}' expected. (2:1)\n[error]   1 | const {\n[error] > 2 |\n")).toEqual({ failed: "'}' expected. (2:1)", broken: true })
    expect(formatError('prettier', '[error] Invalid configuration for file "/x/b.ts":\n[error] Cannot read')).toEqual({ failed: 'Invalid configuration for file "/x/b.ts":' })
    expect(formatError('biome', '/x/bad.ts:1:8 parse ━━━━━\n\n  × Expected an identifier.\n  \n  > 1 │ const {\n\nformat ━━━\n\n  × Code formatting aborted\n')).toEqual({ failed: 'Expected an identifier. (1:8)', broken: true })
    expect(formatError('ruff', 'error: Failed to parse a.py:2:1: unexpected EOF while parsing')).toEqual({ failed: 'Unexpected EOF while parsing (2:1)', broken: true })
    expect(formatError('black', 'error: cannot parse: a.py:1:5\n    x = (\n        ^\nTokenError: Unexpected EOF')).toMatchObject({ failed: expect.stringContaining('(1:5)'), broken: true })
    expect(formatError('rustfmt', 'error: this file contains an unclosed delimiter\n --> <stdin>:1:12\n  |\n')).toEqual({ failed: 'This file contains an unclosed delimiter (1:12)', broken: true })
    expect(formatError('gofmt', '<standard input>:3:1: expected declaration, found x\n')).toEqual({ failed: 'Expected declaration, found x (3:1)', broken: true })
    expect(formatError('black', '')).toEqual({ failed: 'Black did not say why.' })
  })
  it('sees when ESLint does the work of a formatter', () => {
    expect(['semi', 'indent', '@stylistic/quotes', 'style/semi', 'prettier/prettier', 'format/css'].every(isStyle)).toBe(true)
    expect(['no-unused-vars', 'prefer-const', 'vue/html-indent', 'semi-style-x'].some(isStyle)).toBe(false)
  })
  it('puts one in words for Claude', () => {
    expect(inWords({ line: 4, column: 1, endLine: 4, endColumn: 2, level: 'error', message: 'Two\n  lines', rule: 'semi' })).toBe('line 4: Two lines (semi)')
  })
})
