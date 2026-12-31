import { flat } from '../../shared/find'
import { toast } from './store'

/** Filled in by the chat on screen. */
const none = (): void => toast('Open a chat first.')
export const finder = { open: none }
export const noFinder = (): void => void (finder.open = none)

/** Words in different parts of the page do not belong together, but bold ones in a sentence do. */
const part = (t: Node): Element | null => t.parentElement?.closest('p, li, td, th, pre, div, button, blockquote, .h, .verb') ?? null

/** Where this is in a part of the page, in order. */
export function rangesIn(el: Element, needle: string): Range[] {
  const nodes: { node: Text; from: number }[] = []
  let all = ''
  const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let t = texts.nextNode(); t; t = texts.nextNode()) {
    if (t.parentElement?.closest('.acts, .copy')) continue
    const before = nodes.at(-1)
    if (before && part(before.node) !== part(t)) all += ' '
    nodes.push({ node: t as Text, from: all.length })
    all += flat((t as Text).data)
  }
  const out: Range[] = []
  let k = 0
  for (let at = all.indexOf(needle); needle && at >= 0; at = all.indexOf(needle, at + needle.length)) {
    const end = at + needle.length
    while (k + 1 < nodes.length && nodes[k + 1].from <= at) k++
    let last = k
    while (last + 1 < nodes.length && nodes[last + 1].from < end) last++
    const r = new Range()
    r.setStart(nodes[k].node, at - nodes[k].from)
    r.setEnd(nodes[last].node, end - nodes[last].from)
    out.push(r)
  }
  return out
}
