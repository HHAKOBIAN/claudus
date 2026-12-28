import { lexer, type Token, type Tokens } from 'marked'
import { defineComponent, h, type VNode, type VNodeChild } from 'vue'
import { openFile } from './docs'
import { monaco } from './monaco'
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
    return () => h('div', { class: 'code' }, [
      h('button', { class: 'copy', title: 'Copy', onClick: () => void navigator.clipboard.writeText(props.code) }, 'Copy'),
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
    case 'codespan': return h('code', t.text)
    case 'br': return h('br')
    case 'checkbox': return h('span', (t as { checked?: boolean }).checked ? '☑ ' : '☐ ')
    case 'link': return h('a', { href: t.href, title: t.href, onClick: (e: MouseEvent) => follow(e, t.href) }, inline(t.tokens))
    case 'image': return h('span', t.text || t.href)
    case 'text': return t.tokens ? h('span', inline(t.tokens)) : text(t.text)
    // HTML in an answer is shown as written. It never becomes part of the page.
    default: return 'text' in t && typeof t.text === 'string' ? t.text : t.raw
  }
}

export default defineComponent({
  props: { text: { type: String, required: true } },
  setup: (props) => () => h('div', { class: 'md' }, inline(lexer(props.text)))
})
