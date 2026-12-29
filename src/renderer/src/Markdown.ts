import { lexer, type Token, type Tokens } from 'marked'
import { computed, defineComponent, h, type VNode, type VNodeChild } from 'vue'
import { atPaths, linked, target, unescaped, written } from '../../shared/paths'
import { hidden, isCommand, snippetOf } from '../../shared/snippets'
import { pageAt } from './chat'
import { openPage } from './docs'
import { monaco } from './monaco'
import { openPath, pathMenu, pathOf } from './paths'
import { ask, copy, runOrAsk, save } from './snippets'
import { FILE_MANAGER } from './words'

/** A link says that it leads somewhere, so one word can be a folder too. */
const pathIn = (href: string): string => written(linked(href)) || (/^[\w@.-]*\w$/.test(linked(href)) ? linked(href) : '')
function follow(e: MouseEvent, href: string): void {
  e.preventDefault()
  const page = pageAt(href)
  if (page) return void openPage(page)
  if (/^https?:\/\//i.test(href)) return void window.api.openLink(href)
  if (pathIn(href)) void openPath(e, pathIn(href))
}

// Written like this in normal text, these stand for one character. In code they stay as they are.
const ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&amp;': '&' }
const text = (s: string): string => s.replace(/&(lt|gt|quot|#39|amp);/g, (m) => ENTITIES[m])

/** An address that is written as code, or without its beginning when it is on this computer. */
function address(s: string): string {
  const at = s.trim()
  if (/^https?:\/\/\S+$/i.test(at)) return at
  return /^(?:localhost|127\.0\.0\.1):\d{2,5}(?:\/\S*)?$/.test(at) ? `http://${at}` : ''
}
const anchor = (href: string, inside: VNodeChild): VNode => h('a', {
  href, title: href, onClick: (e: MouseEvent) => follow(e, href), onContextmenu: (e: MouseEvent) => { if (pathOf(pathIn(href))) void pathMenu(e, pathIn(href)) }
}, [inside])

/** Like a button, but not while its text is being selected. */
const press = (open: (e: Event) => void): Record<string, unknown> => ({
  role: 'button', tabindex: 0,
  onClick: (e: Event) => { if (getSelection()?.isCollapsed !== false) open(e) },
  onKeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') open(e) }
})
/** The name of something that is really there. Everything else stays the text it is. */
function path(tag: 'code' | 'span', name: string): VNode | undefined {
  const at = written(name)
  if (!at || !pathOf(at)) return undefined
  const open = (e: Event): void => void pathMenu(e, at)
  return h(tag, { class: 'path', title: `Copy it, or show it in ${FILE_MANAGER}`, ...press(open), onContextmenu: open }, name)
}
const withPaths = (s: string): VNodeChild[] => atPaths(s).map((part, i) => (i % 2 && path('span', part)) || part)

/** Code in a sentence. A command can be copied and run, a path can be copied and shown. */
function span(code: string): VNode {
  const href = address(code)
  if (href) return anchor(href, h('code', code))
  if (!isCommand(code)) return path('code', code) ?? h('code', code)
  return h('code', {
    class: 'cmd', title: 'Copy or run',
    ...press((e) => {
      const s = snippetOf(code, 'sh')
      if (!s) return
      e.preventDefault()
      ask(s, e.currentTarget as Element, true)
    })
  }, code)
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
/** Text and the escaped letters in it as one, so that a path stays whole. */
function joined(tokens: Token[]): Token[] {
  const out: Token[] = []
  for (const t of tokens) {
    const last = out.at(-1)
    const before = last?.type === 'text' && !last.tokens ? last : undefined
    if (t.type !== 'escape' && (t.type !== 'text' || t.tokens)) out.push(t)
    else {
      const add = t.type === 'text' ? t.text : unescaped(before?.text ?? '', t.raw).replace('&', '&amp;')
      if (before) out[out.length - 1] = { ...before, text: before.text + add }
      else out.push({ type: 'text', raw: t.raw, text: add })
    }
  }
  return out
}
const inline = (tokens: Token[] | undefined): VNodeChild[] => joined(tokens ?? []).map(one)
function one(t: Token): VNodeChild {
  switch (t.type) {
    case 'space': case 'def': return null
    case 'heading': return h('p', { class: `h h${Math.min((t as Tokens.Heading).depth, 3)}` }, inline(t.tokens))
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
        h('thead', h('tr', header.map((c) => h('th', inline(c.tokens))))),
        h('tbody', rows.map((r) => h('tr', r.map((c) => h('td', inline(c.tokens))))))
      ]))
    }
    case 'strong': return h('strong', inline(t.tokens))
    case 'em': return h('em', inline(t.tokens))
    case 'del': return h('del', inline(t.tokens))
    case 'codespan': return linking ? h('code', t.text) : span(t.text)
    case 'br': return h('br')
    case 'checkbox': return h('span', (t as { checked?: boolean }).checked ? '☑ ' : '☐ ')
    case 'link': return link(t as Tokens.Link)
    case 'image': return h('span', t.text || t.href)
    case 'text': return t.tokens ? h('span', inline(t.tokens)) : linking ? text(t.text) : withPaths(text(t.text))
    // HTML in an answer is shown as written. It never becomes part of the page.
    default: return 'text' in t && typeof t.text === 'string' ? t.text : t.raw
  }
}

/** What a person wrote, or a program printed, stays as it is. Only the links and paths in it work. */
export const Plain = defineComponent({
  props: { text: { type: String, required: true } },
  setup: (props) => () => props.text.split(/(https?:\/\/[^\s<>"'`]*[^\s<>"'`.,;:!?)\]}])/i).flatMap((s, i) => (i % 2 ? [anchor(s, s)] : withPaths(s)))
})

export default defineComponent({
  props: { text: { type: String, required: true } },
  setup(props) {
    // It is drawn again when a path in it turns out to be there.
    const tokens = computed(() => lexer(props.text))
    return () => h('div', { class: 'md' }, inline(tokens.value))
  }
})
