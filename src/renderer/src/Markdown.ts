import { lexer, type Token, type Tokens } from 'marked'
import { computed, defineComponent, h, type VNode, type VNodeChild } from 'vue'
import { hidden, isCommand, snippetOf } from '../../shared/snippets'
import { openFile } from './docs'
import { monaco } from './monaco'
import { ask, copy, runOrAsk, save } from './snippets'
import { root } from './store'

function follow(e: MouseEvent, href: string): void {
  e.preventDefault()
  if (/^https?:\/\//i.test(href)) return void window.api.openLink(href)
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return
  let path = href.replace(/#.*$/, '').replace(/:\d+(-\d+)?$/, '')
  try {
    path = decodeURIComponent(path)
  } catch { /* A name with a plain % in it. */ }
  if (path) void openFile(root.value && path.startsWith(`${root.value}/`) ? path.slice(root.value.length + 1) : path)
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
const anchor = (href: string, inside: VNodeChild): VNode => h('a', { href, title: href, onClick: (e: MouseEvent) => follow(e, href) }, [inside])

/** Code in a sentence. A command can be copied and run, but not while its text is being selected. */
function span(code: string): VNode {
  const href = address(code)
  if (href) return anchor(href, h('code', code))
  if (!isCommand(code)) return h('code', code)
  const open = (e: Event): void => {
    const s = getSelection()?.isCollapsed === false ? undefined : snippetOf(code, 'sh')
    if (!s) return
    e.preventDefault()
    ask(s, e.currentTarget as Element, true)
  }
  return h('code', { class: 'cmd', role: 'button', tabindex: 0, title: 'Copy or run', onClick: open, onKeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') open(e) } }, code)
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
    return () => address(props.code) ? h('p', [anchor(address(props.code), h('code', props.code.trim()))]) : h('div', { class: 'code' }, [
      bar(),
      h('pre', { key: props.code }, h('code', { onVnodeMounted: (v: VNode) => void color(v.el as Element) }, props.code))
    ])
  }
})

const inline = (tokens: Token[] | undefined): VNodeChild[] => (tokens ?? []).map(one)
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
    case 'codespan': return span(t.text)
    case 'br': return h('br')
    case 'checkbox': return h('span', (t as { checked?: boolean }).checked ? '☑ ' : '☐ ')
    case 'link': return anchor(t.href, inline(t.tokens))
    case 'image': return h('span', t.text || t.href)
    case 'text': return t.tokens ? h('span', inline(t.tokens)) : text(t.text)
    // HTML in an answer is shown as written. It never becomes part of the page.
    default: return 'text' in t && typeof t.text === 'string' ? t.text : t.raw
  }
}

/** What a person wrote stays as it is. Only the links in it work. */
export const Plain = defineComponent({
  props: { text: { type: String, required: true } },
  setup: (props) => () => props.text.split(/(https?:\/\/[^\s<>"'`]*[^\s<>"'`.,;:!?)\]}])/i).map((s, i) => (i % 2 ? anchor(s, s) : s))
})

export default defineComponent({
  props: { text: { type: String, required: true } },
  setup: (props) => () => h('div', { class: 'md' }, inline(lexer(props.text)))
})
