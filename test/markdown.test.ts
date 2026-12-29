import { lexer } from 'marked'
import { describe, expect, it } from 'vitest'
import { anchorOf, fileAt, MARKDOWN, partsOf, split } from '../src/shared/markdown'
import { hasText, lookOf, opensHere } from '../src/shared/paths'
import { cleanSettings } from '../src/shared/settings'

describe('Markdown files', () => {
  it('are known by their ending, and open from everywhere', () => {
    for (const p of ['README.md', 'a/b.MD', 'x.markdown', 'C:\\x\\y.md']) expect(lookOf(p), p).toBe('markdown')
    for (const p of ['md', 'x.mdx', 'a.md.txt', 'readme']) expect(MARKDOWN.test(p), p).toBe(false)
    expect(hasText('README.md')).toBe(true)
    expect(opensHere({ path: '/tmp/plan.md', inside: '', dir: false, size: 10, at: 0, temp: true })).toBe(true)
    expect(opensHere({ path: '/x/docs.md', inside: 'docs.md', dir: true, size: 0, at: 0, temp: false })).toBe(false)
  })
  it('open formatted, unless the last one was read as text', () => {
    expect(cleanSettings({}).markdown).toBe('formatted')
    expect(cleanSettings({ markdown: 'text' }).markdown).toBe('text')
    expect(cleanSettings({ markdown: 'x' }).markdown).toBe('formatted')
  })
})
describe('split', () => {
  it('takes the settings at the start apart, and knows the line of the rest', () => {
    expect(split('---\nname: a\ndescription: b\n---\n\n# A\n')).toEqual({ head: 'name: a\ndescription: b', body: '\n# A\n', from: 5 })
    expect(split('\uFEFF---\r\nname: a\r\n---\r\ntext')).toEqual({ head: 'name: a', body: 'text', from: 4 })
    expect(split('---\n# note\nname: a\n---')).toMatchObject({ head: '# note\nname: a', body: '' })
  })
  it('leaves lines across the page alone', () => {
    for (const t of ['# A\n---\nx: 1\n---\n', '---\nHello there\n---\nx', '---\nname: a\n', '']) expect(split(t)).toEqual({ head: '', body: t, from: 1 })
  })
})
it('names headings like GitHub does', () => {
  const used = new Map<string, number>()
  expect(['Build it yourself', 'What’s new?', 'A & B', 'Größe_x', 'Build it yourself', '你好 World', 'v1.2.3 (beta)'].map((h) => anchorOf(h, used)))
    .toEqual(['build-it-yourself', 'whats-new', 'a--b', 'größe_x', 'build-it-yourself-1', '你好-world', 'v123-beta'])
})
describe('fileAt', () => {
  it('starts from the folder of the file', () => {
    expect(fileAt('/w/shop', 'README.md', 'docs/a%20b.md#part')).toBe('docs/a b.md')
    expect(fileAt('/w/shop', 'docs/guide/x.md', '../pics/a.png?raw=true')).toBe('docs/pics/a.png')
    expect(fileAt('/w/shop', 'docs/x.md', '/LICENSE')).toBe('LICENSE')
    expect(fileAt('/w/shop', 'docs/x.md', '../../other/y.md')).toBe('/w/other/y.md')
    expect(fileAt('/w/shop', 'x.md', '100%.md')).toBe('100%.md')
    expect(fileAt('/w/shop', '/tmp/out/plan.md', 'a.png')).toBe('/tmp/out/a.png')
    expect(fileAt('/w/shop', '/tmp/out/plan.md', '/etc/x.png')).toBe('/etc/x.png')
    expect(fileAt('/w/shop', 'x.md', '../../../../../a.png')).toBe('/a.png')
  })
  it('works with the folders of Windows', () => {
    expect(fileAt('C:\\w\\shop', 'docs/x.md', 'pics\\a.png')).toBe('docs/pics/a.png')
    expect(fileAt('C:\\w\\shop', 'docs/x.md', '..\\..\\other\\a.png')).toBe('C:/w/other/a.png')
    expect(fileAt('C:\\w\\shop', 'D:\\out\\plan.md', 'a.png')).toBe('D:/out/a.png')
    expect(fileAt('C:\\w\\shop', 'x.md', 'D:\\a.png')).toBe('D:/a.png')
  })
  it('never leads to another computer, or to an address', () => {
    for (const h of ['https://example.com/a.png', '//evil.example/a.png', '\\\\evil\\share\\a.png', '%2F%2Fevil/a.png', '%5C%5Cevil%5Ca.png', 'mailto:a@example.com', 'javascript:alert(1)', 'file:///etc/passwd', '#part', '', 'a\u0000b', '.'])
      expect(fileAt('/w/shop', 'x.md', h), h).toBe('')
  })
})
describe('partsOf', () => {
  it('cuts HTML at its tags', () => {
    expect(partsOf('<p align="center">A <img src=\'a.png\' width=20 alt><br/>b</P>')).toEqual([
      { open: 'p', attrs: { align: 'center' }, alone: false, raw: '<p align="center">' }, { text: 'A ' },
      { open: 'img', attrs: { src: 'a.png', width: '20', alt: '' }, alone: true, raw: "<img src='a.png' width=20 alt>" },
      { open: 'br', attrs: {}, alone: true, raw: '<br/>' }, { text: 'b' }, { close: 'p', raw: '</P>' }
    ])
  })
  it('leaves comments out, also one that never ends, and other signs alone', () => {
    expect(partsOf('a<!-- <b> -->b<!-- c')).toEqual([{ text: 'a' }, { text: 'b' }])
    expect(partsOf('1 < 2 > 0 <3')).toEqual([{ text: '1 < 2 > 0 <3' }])
  })
  it('stays fast with odd input', () => {
    const t = performance.now()
    partsOf(`<a${' '.repeat(50000)}`); partsOf('<a b='.repeat(20000)); partsOf(`<a ${'b '.repeat(30000)}`); split(`---\n${'\n'.repeat(50000)}x`)
    expect(performance.now() - t).toBeLessThan(1500)
  })
})
it('finds the line of each part, because all of the text is in the parts', () => {
  const text = '# A\n\n\ntext\nmore\n\n- a\n\n  b\n- c\n\n```js\nx\n\ny\n```\n<details>\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n</details>\n\n[x]: y\n\nEnd\n'
  expect(lexer(text).map((t) => t.raw).join('')).toBe(text)
})
