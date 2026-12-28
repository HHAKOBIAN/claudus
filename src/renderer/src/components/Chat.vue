<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { ChatItem, ToolUse } from '../../../shared/chat'
import { chat, items, waitingHere, working } from '../chat'
import { settings } from '../settings'
import Markdown from '../Markdown'
import { showTerminal } from '../chat'
import Icon from './Icon.vue'
import ToolRow from './ToolRow.vue'

type Row = Exclude<ChatItem, { kind: 'tool' }> | { id: string; kind: 'tools'; tools: ToolUse[] }

/** Steps that follow each other form one group, so a long job stays readable. */
const rows = computed<Row[]>(() => {
  const out: Row[] = []
  for (const i of items.value) {
    const last = out[out.length - 1]
    if (i.kind !== 'tool') out.push(i)
    else if (last?.kind === 'tools') last.tools.push(i.tool)
    else out.push({ id: i.id, kind: 'tools', tools: [i.tool] })
  }
  return out
})
const open = reactive(new Set<string>())
const count = (n: number, one: string): string => (n ? `${n} ${one}${n > 1 ? 's' : ''}` : '')
function summary(tools: ToolUse[]): string {
  const files = new Set(tools.filter((t) => t.verb === 'Edited' || t.verb === 'Wrote').map((t) => t.path)).size
  const n = (...verbs: string[]): number => tools.filter((t) => verbs.includes(t.verb)).length
  const reads = n('Read')
  const runs = n('Command')
  const looks = n('Searched for')
  const rest = tools.length - n('Edited', 'Wrote', 'Read', 'Command', 'Searched for')
  const parts = [
    files && `edited ${count(files, 'file')}`, reads && `read ${count(reads, 'file')}`, looks && `searched ${looks === 1 ? 'once' : `${looks} times`}`,
    runs && `ran ${count(runs, 'command')}`, rest && count(rest, 'other step')
  ].filter(Boolean).join(', ')
  return parts[0].toUpperCase() + parts.slice(1)
}
/** While Claude works, the group it is in stays open at its last steps. */
const folded = (r: Row & { kind: 'tools' }, last: boolean): boolean => r.tools.length > 3 && !open.has(r.id) && !(last && working.value)
const shown = (r: Row & { kind: 'tools' }, last: boolean): ToolUse[] => (last && working.value && !open.has(r.id) ? r.tools.slice(-3) : r.tools)

const el = ref<HTMLElement>()
const inner = ref<HTMLElement>()
const atEnd = ref(true)
const toEnd = (): void => { if (el.value) el.value.scrollTop = el.value.scrollHeight }
function scrolled(): void {
  const e = el.value!
  atEnd.value = e.scrollHeight - e.scrollTop - e.clientHeight < 40
}
let observer: ResizeObserver | undefined
onMounted(() => {
  // New messages, a wider window or an opened step: stay at the end unless the person scrolled up.
  observer = new ResizeObserver(() => { if (atEnd.value) toEnd() })
  observer.observe(inner.value!)
  observer.observe(el.value!)
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => chat.sessionId, () => { atEnd.value = true; open.clear(); void nextTick(toEnd) })
watch(() => waitingHere.value.length, (n, before) => { if (n > before) { atEnd.value = true; void nextTick(toEnd) } })
const copy = (text: string): void => void navigator.clipboard.writeText(text)
</script>

<template>
  <div class="chat">
    <div ref="el" class="scroll" :style="{ fontSize: settings.codeSize + 'px' }" tabindex="-1" @scroll.passive="scrolled">
      <div ref="inner" class="inner" role="log" aria-label="Messages">
        <p v-if="chat.cut" class="note">Earlier messages are not shown here. <button class="more" @click="showTerminal(true)">Open the terminal</button> to see them.</p>
        <p v-if="chat.loaded && !rows.length && !waitingHere.length" class="note">{{ chat.missing ? 'This conversation has no messages yet.' : 'No messages yet.' }}</p>

        <template v-for="(r, i) in rows" :key="r.id">
          <div v-if="r.kind === 'user'" class="user"><span v-if="r.images" class="dim">{{ r.images === 1 ? '1 image' : `${r.images} images` }}{{ r.text ? '\n' : '' }}</span>{{ r.text }}</div>
          <div v-else-if="r.kind === 'claude'" class="claude"><Markdown :text="r.text" /><button class="icon-btn copy" title="Copy this answer" aria-label="Copy this answer" @click="copy(r.text)"><Icon name="copy" /></button></div>
          <pre v-else-if="r.kind === 'note'" class="note out" :class="{ bad: r.bad }">{{ r.text }}</pre>
          <div v-else class="tools">
            <button v-if="folded(r, i === rows.length - 1)" class="fold" @click="open.add(r.id)"><Icon name="chevron" />{{ summary(r.tools) }}</button>
            <template v-else>
              <button v-if="shown(r, i === rows.length - 1).length < r.tools.length" class="fold" @click="open.add(r.id)"><Icon name="chevron" />{{ r.tools.length - 3 }} earlier {{ r.tools.length === 4 ? 'step' : 'steps' }}</button>
              <button v-else-if="open.has(r.id)" class="fold" @click="open.delete(r.id)"><Icon name="chevron" class="down" />{{ summary(r.tools) }}</button>
              <ToolRow v-for="(t, n) in shown(r, i === rows.length - 1)" :key="n" :tool="t" />
            </template>
          </div>
        </template>

        <div v-for="p in waitingHere" :key="p.text" class="user wait" title="Claude reads this when it is ready">{{ p.text }}</div>
        <p v-if="working" class="busy" role="status"><span class="dot working" />Claude is working</p>
      </div>
    </div>
    <button v-if="!atEnd" class="btn end" @click="toEnd"><Icon name="down" />Latest</button>
  </div>
</template>

<style scoped>
.chat { position: relative; flex: 1; min-height: 0; }
.scroll { height: 100%; overflow-y: auto; outline: none; }
.inner { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px 8px; max-width: 860px; margin: 0 auto; }
.inner > * { flex: none; }
.user { align-self: flex-end; max-width: 88%; padding: 7px 11px; border-radius: 10px; background: var(--selected); color: var(--strong); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.wait { opacity: .6; }
.claude { position: relative; user-select: text; }
.copy { position: absolute; top: -4px; right: -8px; opacity: 0; background: var(--panel); }
.claude:hover .copy, .copy:focus-visible { opacity: 1; }
.tools { display: grid; min-width: 0; }
.fold { display: flex; align-items: center; gap: 5px; min-height: 22px; color: var(--dim); }
.fold:hover { color: var(--text); }
.fold svg { width: 12px; height: 12px; }
.down { transform: rotate(90deg); }
.note { margin: 0; color: var(--dim); font-size: 12px; }
.out { font-family: var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.bad { font-family: var(--ui); font-size: inherit; color: var(--red); }
.more { color: var(--accent); }
.busy { display: flex; align-items: center; gap: 8px; color: var(--dim); }
.end { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); box-shadow: 0 4px 16px #0004; }
</style>

<style>
.md { overflow-wrap: anywhere; line-height: 1.55; }
.md > * + *, .md blockquote > * + * { margin-top: .6em; }
.md .h { font-weight: 600; color: var(--strong); margin-top: 1em; }
.md .h1 { font-size: 1.2em; } .md .h2 { font-size: 1.1em; }
.md strong { font-weight: 600; color: var(--strong); }
.md ul, .md ol { padding-left: 1.5em; }
.md ul { list-style: disc; } .md ol { list-style: decimal; }
.md li + li { margin-top: .2em; } .md li.task { list-style: none; margin-left: -1.2em; }
.md code { font-family: var(--mono); font-size: .92em; padding: .1em .35em; border-radius: 4px; background: var(--soft); }
.md .code { position: relative; }
.md .code pre { margin: 0; padding: 9px 12px; border-radius: 8px; background: var(--raised); overflow-x: auto; line-height: 1.5; }
.md .code code { padding: 0; background: none; }
.md .code .copy { position: absolute; top: 5px; right: 6px; padding: 1px 8px; border-radius: 5px; font-size: 12px; color: var(--dim); background: var(--control); opacity: 0; }
.md .code:hover .copy, .md .code .copy:focus-visible { opacity: 1; }
.md a { color: var(--accent); text-decoration: none; } .md a:hover { text-decoration: underline; }
.md blockquote { margin: 0; padding-left: 12px; border-left: 2px solid var(--line); color: var(--dim); }
.md hr { border: 0; border-top: 1px solid var(--line); }
.md .table { overflow-x: auto; }
.md table { border-collapse: collapse; } .md th, .md td { padding: 4px 10px; border: 1px solid var(--line); text-align: left; vertical-align: top; }
.md th { font-weight: 600; color: var(--strong); }
</style>
