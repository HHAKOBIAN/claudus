import { lexer, type Token, type Tokens } from 'marked'
import { cloneVNode, computed, defineComponent, h, isVNode, ref, watch, type VNode, type VNodeChild } from 'vue'
import { anchorOf, fileAt, partsOf, split } from '../../shared/markdown'
import { atPaths, linked, target, unescaped, written } from '../../shared/paths'
import { atCommands, hidden, isCommand, snippetOf } from '../../shared/snippets'
import { pageAt } from './chat'
import Icon from './components/Icon.vue'
import { openPage } from './docs'
import { monaco } from './monaco'
import { linkMenu, openPath, pathMenu, pathOf } from './paths'
import { fail } from './store'
import { ask, copy, runOrAsk, save } from './snippets'
import { FILE_MANAGER } from './words'

/** A link says that it leads somewhere, so one word can be a folder too. */
const pathIn = (href: string): string => written(linked(href)) || (/^[\w@.-]*\w$/.test(linked(href)) ? linked(href) : '')
/** The file that is being drawn, if it is not a message. Its links and pictures start from its own folder. */
interface Source { root: string; path: string; used: Map<string, number> }
let file: Source | undefined
/** As a path that can't be taken for a single word. */
const near = (f: Source, href: string): string => { const at = fileAt(f.root, f.path, href); return !at || /^(?:\/|[A-Za-z]:)/.test(at) ? at : `./${at}` }

function follow(e: MouseEvent, href: string, from?: Source): void {
  e.preventDefault()
  if (from && href.startsWith('#')) {
    const name = linked(href.slice(1))
    const all = (e.currentTarget as Element).closest('.md')?.querySelectorAll<HTMLElement>('[data-name]') ?? []
    return [...all].find((x) => x.dataset.name === name || x.dataset.name === name.toLowerCase())?.scrollIntoView({ block: 'start' })
  }
  const page = pageAt(href)
  if (page) return void openPage(page)
  if (/^https?:\/\//i.test(href)) return void window.api.openLink(href)
  const to = from ? near(from, href) : pathIn(href)
  if (to) void openPath(e, to)
}

// Written like this in normal text, these stand for one character. In code they stay as they are.
const ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&amp;': '&' }
const text = (s: string): string => {
  if (file && /&[a-z#\d]+;/i.test(s)) return new DOMParser().parseFromString(`<textarea>\n${s.replace(/</g, '&lt;')}`, 'text/html').querySelector('textarea')?.value ?? s
  return s.replace(/&(lt|gt|quot|#39|amp);/g, (m) => ENTITIES[m])
}

/** An address that is written as code, or without its beginning when it is on this computer. */
function address(s: string): string {
  const at = s.trim()
  if (/^https?:\/\/\S+$/i.test(at)) return at
  return /^(?:localhost|127\.0\.0\.1):\d{2,5}(?:\/\S*)?$/.test(at) ? `http://${at}` : ''
}
function anchor(href: string, inside: VNodeChild): VNode {
  const from = file
  const name = from ? near(from, href) : pathIn(href)
  return h('a', {
    href, title: href, onClick: (e: MouseEvent) => follow(e, href, from),
    onContextmenu: (e: MouseEvent) => {
      if (/^https?:\/\//i.test(href)) void linkMenu(e, href)
      else if (name && (from || pathOf(name))) void pathMenu(e, name)
    }
  }, [inside])
}

/** Like a button, but not while its text is being selected. */
const press = (open: (e: Event) => void): Record<string, unknown> => ({
  role: 'button', tabindex: 0,
  onClick: (e: Event) => { if (getSelection()?.isCollapsed !== false) open(e) },
  onKeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') open(e) }
})
/** What can be done with a name, if it is that of something that is really there. */
function pathDoes(name: string): ((e: Event) => void) | undefined {
  const at = written(name)
  return at && pathOf(at) ? (e) => void pathMenu(e, at) : undefined
}
/** Copies or runs a command. */
const commandDoes = (code: string) => (e: Event): void => {
  const s = snippetOf(code, 'sh')
  if (!s) return
  e.preventDefault()
  ask(s, e.currentTarget as Element, true)
}
const PATH = `Copy it, or show it in ${FILE_MANAGER}`
const COMMAND = 'Copy or run'
/** Everything that is no path stays the text it is. */
function path(tag: 'code' | 'span', name: string): VNode | undefined {
  const open = pathDoes(name)
  return open && h(tag, { class: 'path', title: PATH, ...press(open), onContextmenu: open }, name)
}
const withPaths = (s: string): VNodeChild[] => file ? [s] : atPaths(s).map((part, i) => (i % 2 && path('span', part)) || part)
/** goesOn: something else follows it in the same sentence. */
const sentence = (s: string, goesOn: boolean): VNodeChild[] => file ? [s] : atCommands(s, goesOn).flatMap((part, i) => (i % 2 ? [span(part)] : withPaths(part)))

/** Code in a sentence. A command can be copied and run, a path can be copied and shown. */
function span(code: string): VNode {
  const href = address(code)
  if (href) return anchor(href, h('code', code))
  if (!isCommand(code)) return path('code', code) ?? h('code', code)
  return h('code', { class: 'cmd', title: COMMAND, ...press(commandDoes(code)) }, code)
}

const Code = defineComponent({
  props: { code: { type: String, required: true }, lang: { type: String, default: '' } },
  setup(props) {
    const color = async (el: Element | null): Promise<void> => {
      const lang = monaco.languages.getLanguages().find((l) => l.id === props.lang || l.aliases?.some((a) => a.toLowerCase() === props.lang) || l.extensions?.includes(`.${props.lang}`))
      if (!el || !lang || props.code.length > 20000) return
      const html = await monaco.editor.colorize(props.code, lang.id, {}).catch(() => '')
      // Monaco escapes the code. It only adds spans for the colors.
      if (html && el.isConnected) el.innerHTML = html
    }
    const snippet = computed(() => snippetOf(props.code, props.lang))
    const button = (name: string, title: string, onClick: (e: MouseEvent) => void): VNode => h('button', { title, onClick }, name)
    const bar = (): VNode => {
      const s = snippet.value
      if (!s) return h('button', { class: 'copy', title: 'Copy', onClick: () => copy(props.code) }, 'Copy')
      return h('div', { class: 'acts' }, [
        h('span', s.kind === 'script' ? s.file : 'Terminal'),
        button('Copy', 'Copy it', () => copy(s.text)),
        s.kind === 'script' ? button('Download', 'Save it as a file', () => save(s)) : null,
        button('Run', hidden(s.text) ? 'It has characters that you cannot see' : 'Run it on this computer or on a server', (e) => void runOrAsk(s, e.currentTarget as Element))
      ])
    }
    return () => {
      const only = props.code.trim()
      const alone = address(only) ? anchor(address(only), h('code', only)) : !only.includes('\n') && !isCommand(only) && path('code', only)
      return alone ? h('p', [alone]) : h('div', { class: 'code' }, [
        bar(),
        h('pre', { key: props.code }, h('code', { onVnodeMounted: (v: VNode) => void color(v.el as Element) }, props.code))
      ])
    }
  }
})

/** In a link, everything belongs to that link. */
let linking = false
function link(t: Tokens.Link): VNode {
  linking = true
  try {
    return anchor(target(t.raw, t.href), inline(t.tokens))
  } finally {
    linking = false
  }
}
/** A command without the "`" around it, and its end is not there yet: "run ! curl " before an address. */
const isOpen = (s: string): boolean => atCommands(`${s.trimEnd()} x`).length > atCommands(s, true).length
/** Text and the escaped letters in it as one, so that a path stays whole. So does a command with an address in it. */
function joined(tokens: Token[]): Token[] {
  const out: Token[] = []
  for (const [i, t] of tokens.entries()) {
    const last = out.at(-1)
    const before = last?.type === 'text' && !last.tokens ? last : undefined
    const inCommand = !file && t.type === 'link' && t.raw === t.text && !!before && isOpen(text(before.text))
    if (t.type !== 'escape' && (t.type !== 'text' || t.tokens) && !inCommand) out.push(t)
    else {
      const add = t.type === 'escape' ? unescaped(before?.text ?? '', t.raw).replace('&', '&amp;') : t.type === 'link' ? t.raw : t.text
      const goesOn = i < tokens.length - 1 && tokens[i + 1].type !== 'br'
      if (before) out[out.length - 1] = { ...before, text: before.text + add, goesOn }
      else out.push({ type: 'text', raw: t.raw, text: add, goesOn })
    }
  }
  return out
}
const inline = (tokens: Token[] | undefined): VNodeChild[] => file ? nested(joined(tokens ?? [])) : joined(tokens ?? []).map(one)

// ---- Files. They have HTML and pictures, which a message shows as they are written. ----

/** A picture next to the file. One from the internet is only a link: loading it would tell its server who reads this. */
const Picture = defineComponent({
  inheritAttrs: false,
  props: { src: { type: String, required: true }, alt: { type: String, default: '' }, root: { type: String, required: true }, path: { type: String, required: true }, link: Boolean },
  setup(props, { attrs }) {
    const url = ref('')
    watch(() => [props.src, props.root, props.path], async () => {
      url.value = /^data:image\//i.test(props.src) ? props.src : ''
      const at = fileAt(props.root, props.path, props.src)
      if (!url.value && at) url.value = await window.api.view(props.root, at).then((v) => (v.look === 'image' ? v.url : ''), () => '')
    }, { immediate: true })
    const web = (): string => (/^(?:https?:)?\/\//i.test(props.src) ? props.src.replace(/^\/\//, 'https://') : '')
    return () => {
      if (url.value) return h('img', { ...attrs, src: url.value, alt: props.alt, title: props.alt || undefined, onError: () => (url.value = '') })
      const name = props.alt || props.src.split(/[\\/]/).pop() || 'Picture'
      if (web() && !props.link) return h('a', { class: 'far', href: web(), title: `A picture on the internet: ${web()}`, onClick: (e: MouseEvent) => { e.preventDefault(); window.api.openLink(web()).catch(fail) } }, name)
      return h('span', { class: 'far', title: web() ? 'A picture on the internet' : `Not there: ${props.src}` }, name)
    }
  }
})
const picture = (src: string, alt: string, more: Record<string, unknown> = {}): VNode => h(Picture, { src, alt, root: file!.root, path: file!.path, link: linking, ...more })

/** What HTML in a file may become. Everything else in it is shown as written, and nothing in it runs. */
const TAGS = new Set('a abbr b blockquote br center code dd del details div dl dt em figcaption figure font h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p picture pre s samp small source span strike strong sub summary sup table tbody td tfoot th thead tr u ul var wbr'.split(' '))
/** Their content is no text for a reader. */
const SILENT = new Set(['script', 'style', 'svg', 'template', 'iframe', 'object', 'video', 'audio'])
interface Frame { tag: string; attrs: Record<string, string>; raw: string; into: VNodeChild[]; linking: boolean }

function element({ tag, attrs, into }: Pick<Frame, 'tag' | 'attrs' | 'into'>): VNodeChild {
  const align = tag === 'center' ? 'center' : /^(?:left|right|center)$/i.exec(attrs.align ?? '')?.[0].toLowerCase()
  const size = Object.fromEntries(['width', 'height'].flatMap((k) => (/^\d{1,4}(?:%|px)?$/.test(attrs[k] ?? '') ? [[k, /%/.test(attrs[k]) ? attrs[k] : `${parseInt(attrs[k])}px`]] : [])))
  const props: Record<string, unknown> = { ...(align ? { style: { textAlign: align } } : {}), ...(attrs.id || attrs.name ? { 'data-name': attrs.id || attrs.name } : {}) }
  if (tag === 'img') return attrs.src ? picture(attrs.src, attrs.alt ?? '', { style: size }) : null
  if (tag === 'source' || tag === 'wbr') return null
  if (tag === 'a') return attrs.href ? anchor(attrs.href, into) : h('span', props, into)
  if (tag === 'details') return h('details', { ...props, open: 'open' in attrs || undefined }, into)
  if (/^h\d$/.test(tag)) return h(tag, { ...props, class: `h ${tag}` }, into)
  if (tag === 'table') return h('div', { class: 'table', ...props }, h('table', into))
  const plain: Record<string, string> = { center: 'div', font: 'span', picture: 'span' }
  return h(plain[tag] ?? tag, props, /^(?:br|hr)$/.test(tag) ? undefined : into)
}
/** Tags open and close in separate parts of the text, with Markdown between them. */
function nested(tokens: Token[], lines?: () => number): VNodeChild[] {
  const out: VNodeChild[] = []
  const frames: Frame[] = []
  const add = (x: VNodeChild): void => void (frames.at(-1)?.into ?? out).push(x)
  const before = linking
  const close = (): void => { const f = frames.pop()!; linking = f.linking; add(SILENT.has(f.tag) ? null : element(f)) }
  for (const t of tokens) {
    const line = lines?.()
    if (t.type !== 'html') {
      const made = one(t)
      add(line !== undefined && isVNode(made) ? cloneVNode(made, { 'data-line': line }) : made)
    } else for (const p of partsOf(t.raw)) {
      if ('text' in p) { if (p.text.trim() || frames.length) add(text(p.text)) }
      else if ('open' in p) {
        if (!TAGS.has(p.open) && !SILENT.has(p.open)) add(p.raw)
        else if (p.alone) add(element({ tag: p.open, attrs: p.attrs, into: [] }))
        else {
          frames.push({ tag: p.open, attrs: p.attrs, raw: p.raw, into: [], linking })
          if (p.open === 'a') linking = true
        }
      } else if (frames.some((f) => f.tag === p.close)) {
        while (frames.at(-1)!.tag !== p.close) close()
        close()
      } else if (!TAGS.has(p.close) && !SILENT.has(p.close)) add(p.raw)
    }
  }
  // One that never closes must not hide the rest.
  while (frames.length) {
    const f = frames.at(-1)!
    if (SILENT.has(f.tag)) { frames.pop(); add(f.raw); f.into.forEach(add) } else close()
  }
  linking = before
  return out
}
/** The words of a heading, without what makes them bold or a link. */
const wordsOf = (tokens: Token[] | undefined): string => (tokens ?? []).map((t) => t.type === 'html' ? '' : 'tokens' in t && t.tokens ? wordsOf(t.tokens) : 'text' in t ? text(String(t.text)) : '').join('')

/** A Markdown file as a page. data-line: where a part begins in the text. */
export const MarkdownFile = defineComponent({
  props: { text: { type: String, required: true }, root: { type: String, required: true }, path: { type: String, required: true } },
  setup(props) {
    const parts = computed(() => { const s = split(props.text); return { ...s, tokens: lexer(s.body) } })
    return () => {
      const { head, tokens, from } = parts.value
      let next = from
      let i = 0
      const lines = (): number => { const at = next; next += tokens[i++].raw.split('\n').length - 1; return at }
      file = { root: props.root, path: props.path, used: new Map() }
      try {
        return h('div', { class: 'md doc' }, [head ? h(Code, { code: head, lang: 'yaml', 'data-line': 1 }) : null, ...nested(tokens, lines)])
      } finally {
        file = undefined
      }
    }
  }
})
const side = (c: Tokens.TableCell): { style?: { textAlign: 'left' | 'right' | 'center' } } | null => (c.align ? { style: { textAlign: c.align } } : null)
function one(t: Token): VNodeChild {
  switch (t.type) {
    case 'space': case 'def': return null
    case 'heading': if (file) return h(`h${(t as Tokens.Heading).depth}`, { class: `h h${(t as Tokens.Heading).depth}`, 'data-name': anchorOf(wordsOf(t.tokens), file.used) }, inline(t.tokens))
      return h('p', { class: `h h${Math.min((t as Tokens.Heading).depth, 3)}` }, inline(t.tokens))
    case 'paragraph': return h('p', inline(t.tokens))
    case 'blockquote': return h('blockquote', inline(t.tokens))
    case 'hr': return h('hr')
    case 'code': return h(Code, { code: t.text, lang: (t.lang ?? '').split(/\s/)[0].toLowerCase() })
    case 'list': {
      const l = t as Tokens.List
      return h(l.ordered ? 'ol' : 'ul', l.ordered && l.start !== 1 ? { start: l.start } : null, l.items.map((i) => h('li', { class: { task: i.task } }, inline(i.tokens))))
    }
    case 'table': {
      const { header, rows } = t as Tokens.Table
      return h('div', { class: 'table' }, h('table', [
        h('thead', h('tr', header.map((c) => h('th', side(c), inline(c.tokens))))),
        h('tbody', rows.map((r) => h('tr', r.map((c) => h('td', side(c), inline(c.tokens))))))
      ]))
    }
    case 'strong': return h('strong', inline(t.tokens))
    case 'em': return h('em', inline(t.tokens))
    case 'del': return h('del', inline(t.tokens))
    case 'codespan': return linking ? h('code', t.text) : span(t.text)
    case 'br': return h('br')
    case 'checkbox': return h('span', (t as { checked?: boolean }).checked ? '☑ ' : '☐ ')
    case 'link': return link(t as Tokens.Link)
    case 'image': return file ? picture(t.href, t.text) : h('span', t.text || t.href)
    case 'text': return t.tokens ? h('span', inline(t.tokens)) : linking ? text(t.text) : sentence(text(t.text), !!(t as { goesOn?: boolean }).goesOn)
    // HTML in an answer is shown as written. It never becomes part of the page.
    default: return 'text' in t && typeof t.text === 'string' ? t.text : t.raw
  }
}

const atLinks = (s: string): string[] => s.split(/(https?:\/\/[^\s<>"'`]*[^\s<>"'`.,;:!?)\]}])/i)
/** What a person wrote, or a program printed, stays as it is. Only the links and paths in it work. */
export const Plain = defineComponent({
  props: { text: { type: String, required: true } },
  setup: (props) => () => atLinks(props.text).flatMap((s, i) => (i % 2 ? [anchor(s, s)] : withPaths(s)))
})

/**
 * A short text of Claude outside of its messages, such as an answer to choose. Of Markdown, it only has `code`.
 * chooses: a click on the text already means something, so there is a small button behind each name instead.
 */
export const Line = defineComponent({
  props: { text: { type: String, required: true }, chooses: Boolean },
  setup(props) {
    const named = (name: string, code: boolean): VNodeChild => {
      const href = address(name)
      const command = isCommand(name)
      const open = href ? (e: Event) => void linkMenu(e, href) : command ? commandDoes(name) : pathDoes(name)
      const shown = code ? h('code', name) : name
      const title = href ? 'Open or copy' : command ? COMMAND : PATH
      return open ? h('span', [shown, h('button', { type: 'button', class: 'tip', title, 'aria-label': `${title}: ${name}`, onClick: open }, h(Icon, { name: 'more' }))]) : shown
    }
    const plain = (s: string, goesOn: boolean): VNodeChild[] => atCommands(s, goesOn).flatMap((c, i) => i % 2 ? [props.chooses ? named(c, true) : span(c)]
      : atLinks(c).flatMap((l, j) => j % 2 ? [props.chooses ? named(l, false) : anchor(l, l)]
        : props.chooses ? atPaths(l).map((p, k) => (k % 2 ? named(p, false) : p)) : withPaths(l)))
    return () => {
      const parts = props.text.split(/`([^`\n]+)`/)
      return parts.flatMap((s, i) => (i % 2 ? [props.chooses ? named(s, true) : span(s)] : plain(s, i < parts.length - 1)))
    }
  }
})

export default defineComponent({
  props: { text: { type: String, required: true } },
  setup(props) {
    // It is drawn again when a path in it turns out to be there.
    const tokens = computed(() => lexer(props.text))
    return () => h('div', { class: 'md' }, inline(tokens.value))
  }
})
