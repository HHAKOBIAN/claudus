import { mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { atPaths, isForPerson, isRemote, linked, namesIn, opensHere, sizeText, target, unescaped, written, type Found } from '../src/shared/paths'

const calls = vi.hoisted(() => [] as string[][])
vi.mock('electron', () => ({
  app: { getPath: () => '/nowhere', isPackaged: false },
  shell: { showItemInFolder: (p: string) => void calls.push(['show', p]), openPath: async (p: string) => (calls.push(['open', p]), '') }
}))
const paths = await import('../src/main/paths')
const { allowRoot } = await import('../src/main/roots')

const file = (path: string, more: Partial<Found> = {}): Found => ({ path, inside: '', dir: false, size: 1000, at: 100, temp: false, ...more })

describe('paths in an answer', () => {
  it('reads a path without the line it points to', () => {
    for (const s of ['src/price.ts:42', 'src/price.ts:42-51', 'src/price.ts:42:7', 'src/price.ts#L42', 'src/price.ts#L42-L51', ' src/price.ts ']) expect(written(s)).toBe('src/price.ts')
    for (const s of ['/tmp/a b/report.pdf', '~/x', './run', 'C:\\Users\\ada\\x.txt', 'C:/Users/ada', 'app/[slug].vue', 'price.ts', '.env', 'Makefile', 'src/']) expect(written(s)).toBe(s)
    expect(written('file:///Users/ada/My%20report.pdf')).toBe('/Users/ada/My report.pdf')
    expect(written('file:///C:/Users/ada/x.pdf')).toBe('C:/Users/ada/x.pdf')
  })
  it('keeps the backslashes of a path on Windows, which Markdown takes out', () => {
    for (const before of ['See C:\\shop', 'C:', '(~', 'in .\\a\\b', `${'x '.repeat(2000)}D:\\a`]) for (const c of '._#(-') expect(unescaped(before, `\\${c}`)).toBe(`\\${c}`)
    for (const [before, raw] of [['1', '\\.'], ['', '\\_'], ['C:\\shop and 1', '\\.'], ['C:\\shop', '\\*'], ['C:', '\\\\'], ['abc:\\x', '\\.']]) expect(unescaped(before, raw)).toBe(raw.slice(1))
    expect(target('[a](<C:\\my shop\\.env>)', 'C:\\my shop.env')).toBe('C:\\my shop\\.env')
    expect(target('[a](C:\\shop\\.claude\\x.md)', '?')).toBe('C:\\shop\\.claude\\x.md')
    for (const raw of ['[a](src/x.ts)', '[a](https://example.com/C:\\x)', '[a](C:\\\\shop\\\\x.md)', '[C:\\x]: y']) expect(target(raw, '?')).toBe('?')
  })
  it('leaves everything else alone', () => {
    for (const s of ['', '.', '..', '/', '~', './', 'price', 'formatPrice()?', 'https://example.com/a.ts', 'localhost:5173/cart', '10:30', 'mailto:ada@example.com', 'a\nb.ts', '<name>/x', 'src/*.ts', 'file:///%E0%A4%A']) expect(written(s)).toBe('')
  })
  it('never looks at another computer', () => {
    for (const s of ['\\\\server\\share\\x.pdf', '//server/share/x.pdf', '/net/server/x', '/Network/x/y', 'file:////server/x.pdf']) {
      expect(written(s)).toBe('')
      expect(isRemote(s.replace('file://', ''))).toBe(true)
    }
  })
  it('finds them in a sentence', () => {
    const found = (s: string): string[] => atPaths(s).filter((_, i) => i % 2)
    expect(found('It is in /tmp/out/report.pdf. Look at src/price.ts:42, (~/notes) and C:\\x\\y.txt!')).toEqual(['/tmp/out/report.pdf', 'src/price.ts:42', '~/notes', 'C:\\x\\y.txt'])
    expect(found('src/a.ts:12:const x = 1\n./b.sh "/var/log/x.log"')).toEqual(['src/a.ts:12', './b.sh', '/var/log/x.log'])
    expect(found('Use /compact, and/or 1/2 of it, he/she, 3.5, price.ts, https://example.com/a/b.html, x://y/z.ts')).toEqual([])
    const s = 'One /tmp/a/b, two src/c.d.ts.'
    expect(atPaths(s).join('')).toBe(s)
  })
  it('collects them from code, links and sentences', () => {
    expect(namesIn('Wrote `out/report.pdf` and [the table](<data/my table.csv>), see [this](docs/a%20b.md#L3) and /tmp/x/y.zip.\n\n```\n/tmp/z/log.txt\n```\nRun `npm test`. [Site](https://example.com/x.pdf)'))
      .toEqual(['out/report.pdf', 'data/my table.csv', 'docs/a b.md', '/tmp/x/y.zip', '/tmp/z/log.txt'])
    expect(linked('100%.txt')).toBe('100%.txt')
  })
  it('offers what is made for a person, and not the code of the project', () => {
    expect(isForPerson(file('/p/report.PDF', { inside: 'report.PDF' }), 500)).toBe(true)
    expect(isForPerson(file('/p/src/price.ts', { inside: 'src/price.ts', at: 900 }), 500)).toBe(false)
    expect(isForPerson(file('/tmp/x/notes.md', { temp: true }), 500)).toBe(true)
    // A project can be in such a folder itself.
    expect(isForPerson(file('/tmp/p/notes.md', { temp: true, inside: 'notes.md' }), 500)).toBe(false)
    expect(isForPerson(file('/p/logo.png', { inside: 'logo.png', at: 100 }), 500)).toBe(false)
    expect(isForPerson(file('/p/chart.png', { inside: 'chart.png', at: 900 }), 500)).toBe(true)
    expect(isForPerson(file('/tmp/x/site.zip', { temp: true, dir: true }), 0)).toBe(false)
  })
  it('opens text of the project, and pictures, PDFs and pages from everywhere', () => {
    expect(opensHere(file('/p/a.ts', { inside: 'a.ts' }))).toBe(true)
    expect(opensHere(file('/p/a.csv', { inside: 'a.csv' }))).toBe(true)
    for (const f of [file('/q/a.pdf'), file('/p/a.png', { inside: 'a.png' }), file('/q/a.HTML', { size: 9e6 })]) expect(opensHere(f)).toBe(true)
    for (const f of [file('/q/a.ts'), file('/p/a.docx', { inside: 'a.docx' }), file('/p/a.mp4', { inside: 'a.mp4' }), file('/p/src', { inside: 'src', dir: true }), file('/p/a.png', { inside: 'a.png', dir: true }), file('/p/a.log', { inside: 'a.log', size: 9e6 })]) expect(opensHere(f)).toBe(false)
  })
  it('writes sizes in words', () => expect([0, 999, 1000, 1530, 48_200, 999_900, 12_400_000, 3.2e9].map(sizeText)).toEqual(['0 bytes', '999 bytes', '1 KB', '1.5 KB', '48 KB', '1 MB', '12 MB', '3.2 GB']))
})

describe('files on this computer', () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'claudus-paths-')))
  const root = join(base, 'shop')
  for (const d of ['shop/src/a', 'shop/src/b', 'other', 'Tool.app/Contents', 'Plain/Contents']) mkdirSync(join(base, d), { recursive: true })
  for (const f of ['shop/src/price.ts', 'shop/src/a/index.ts', 'shop/src/b/index.ts', 'other/report.pdf']) writeFileSync(join(base, f), 'x')
  allowRoot(root)

  it('finds what is there, from the folder on screen or by its full path', async () => {
    const [price, missing, folder, other, up] = await paths.look(root, ['src/price.ts', 'src/none.ts', 'src', join(base, 'other/report.pdf'), '../other/report.pdf'])
    expect(price).toMatchObject({ path: join(root, 'src/price.ts'), inside: 'src/price.ts', dir: false, size: 1 })
    expect(missing).toBeNull()
    expect(folder).toMatchObject({ dir: true, inside: 'src' })
    expect(other).toMatchObject({ inside: '', temp: true })
    expect(up?.path).toBe(other?.path)
  })
  it('does not call a link out of the project a part of it', async () => {
    if (process.platform === 'win32') return
    symlinkSync(join(base, 'other/report.pdf'), join(root, 'link.pdf'))
    expect(await paths.look(root, ['link.pdf'])).toMatchObject([{ inside: '' }])
  })
  it('needs a folder that is open, and full paths without one', async () => {
    await expect(paths.look(join(base, 'other'), ['report.pdf'])).rejects.toThrow('not open')
    expect(await paths.look('', ['src/price.ts', join(root, 'src')])).toMatchObject([null, { dir: true, inside: '' }])
    expect(await paths.look(root, ['//server/share/x.pdf', '/net/server/x', '', 'a\0b', 'x'.repeat(2000)])).toEqual([null, null, null, null, null])
  })
  it('shows a file, and opens only plain folders', async () => {
    calls.length = 0
    await paths.show(join(root, 'src/price.ts'))
    await paths.show(root)
    await paths.show(join(base, 'Tool.app'))
    await paths.show(join(base, 'Plain'))
    const opens = process.platform === 'darwin' ? 'show' : 'open'
    expect(calls.map(([what]) => what)).toEqual(['show', 'open', opens, opens])
    expect(calls[1][1]).toMatch(/shop[\\/]$/)
    await expect(paths.show(join(root, 'none.ts'))).rejects.toThrow('not there any more')
    await expect(paths.show('src/price.ts')).rejects.toThrow('not a path')
    await expect(paths.show('\\\\server\\share')).rejects.toThrow('not a path')
  })
  it('copies a file, also onto itself, and no folder', async () => {
    const from = join(root, 'src/price.ts')
    await paths.checkFile(from)
    await paths.copyTo(from, join(base, 'other/copy.ts'))
    await paths.copyTo(from, from)
    expect(readFileSync(join(base, 'other/copy.ts'), 'utf8') + readFileSync(from, 'utf8')).toBe('xx')
    await expect(paths.checkFile(join(root, 'src'))).rejects.toThrow('folder')
  })
})
