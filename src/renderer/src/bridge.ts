import { onBeforeUnmount, onMounted, watch, type Ref } from 'vue'
import { EVERY, IDEAS, ideaOf } from '../../shared/breaks'
import type { ExtensionInfo, Permission } from '../../shared/extensions'
import { displayName, keyOf } from '../../shared/sessions'
import { cssVars } from '../../shared/theme'
import { EFFORTS, MODELS, PERMISSION_MODES } from '../../shared/types'
import { breaks } from './breaks'
import { newChat } from './chat'
import { openFile } from './docs'
import { change, theme } from './settings'
import { toConversation } from './mention'
import { groupIn, listed, openSubagent, root, select, state, subsOf, toast } from './store'

/** The open pages of extensions, which hear what another page of theirs keeps. */
const pages = new Set<{ id: string; saved: (value: unknown) => void }>()
const saved = (id: string, value: unknown, from?: object): void => pages.forEach((p) => { if (p.id === id && p !== from) p.saved(value ?? null) })
window.api.onExtSaved((id, value) => saved(id, value))

type Method = { needs?: Permission; run: (...args: unknown[]) => unknown }

const str = (v: unknown, what: string, max = 8000): string => {
  if (typeof v !== 'string' || !v.trim()) throw new Error(`${what} must be text`)
  return v.slice(0, max)
}
/** Line breaks and control characters would press keys in Claude Code. */
const oneLine = (s: string): string => s.replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ')
const folder = (): string => {
  if (!root.value) throw new Error('No folder is open')
  return root.value
}
/** full: also what they do, which a panel has to ask for by itself. */
const agents = (full: boolean): object[] => {
  const shown = new Set(listed.value)
  return state.sessions.map((s) => ({
    id: keyOf(s), name: displayName(s), group: groupIn(s), folder: s.cwd, waitingFor: s.waitingFor ?? null, startedAt: s.startedAt, shown: shown.has(s),
    ...(full ? {
      doing: s.doing?.text ?? null, done: s.doing?.done ?? null, total: s.doing?.total ?? null, unread: !!s.unread, failed: s.state === 'failed' || !!s.unread?.failed,
      told: s.doing?.told ?? null, subagents: subsOf(s).map(({ id, parent, name, working }) => ({ id, parent, name, working }))
    } : {})
  }))
}
const changes = (): object => ({ folder: root.value, branch: state.git.branch, files: state.git.changes.map((c) => ({ ...c })) })

/** Everything a panel can ask for. Nothing here starts Claude: the person always presses Enter or Start. */
function methodsFor(ext: ExtensionInfo, name: string, me: object): Map<string, Method> {
  const full = ext.manifest!.permissions.includes('activity')
  return new Map<string, Method>(Object.entries({
    agents: { needs: 'agents', run: () => agents(full) },
    openAgent: {
      needs: 'agents',
      run: (id, subagent) => {
        const s = state.sessions.find((x) => keyOf(x) === id)
        if (!s) throw new Error('This agent is not there any more')
        if (subagent !== undefined && !subsOf(s).some((a) => a.id === subagent)) throw new Error('This subagent is not there any more')
        if (subagent === undefined) select(keyOf(s))
        else openSubagent(keyOf(s), subagent as string)
      }
    },
    changes: { needs: 'files', run: changes },
    files: { needs: 'files', run: () => window.api.gitFiles(folder()) },
    readFile: { needs: 'files', run: async (path) => (await window.api.read(folder(), str(path, 'The path'))).text },
    openFile: { needs: 'files', run: (path, options) => openFile(str(path, 'The path'), !!(options as { diff?: boolean } | undefined)?.diff) },
    type: { needs: 'type', run: (text) => toConversation(oneLine(str(text, 'The text')), false) },
    newAgent: {
      needs: 'type',
      run: (value) => {
        const a = (value ?? {}) as Record<string, unknown>
        if (state.overlay) throw new Error('Another window is open')
        const pick = (v: unknown, list: readonly string[]): string => (typeof v === 'string' && list.includes(v) ? v : '')
        newChat({
          prompt: str(a.prompt, 'The prompt'),
          name: typeof a.name === 'string' ? oneLine(a.name).slice(0, 100) : '',
          model: pick(a.model, MODELS), effort: pick(a.effort, EFFORTS), permissionMode: pick(a.permissionMode, PERMISSION_MODES)
        })
      }
    },
    openLink: {
      needs: 'network',
      run: (url) => {
        const link = str(url, 'The link')
        if (!/^https:\/\//i.test(link)) throw new Error('Only https links can be opened')
        return window.api.openLink(link)
      }
    },
    breaks: { needs: 'breaks', run: () => ({ ...breaks.value, ideas: IDEAS.map(({ hours: _, ...i }) => i) }) },
    takeBreak: { needs: 'breaks', run: (id) => window.api.breakTake(typeof id === 'string' && ideaOf(id) ? id : '') },
    endBreak: { needs: 'breaks', run: () => window.api.breakEnd() },
    remindBreaks: {
      needs: 'breaks',
      run: async (minutes) => {
        if (!EVERY.includes(minutes as number)) throw new Error(`The minutes must be one of ${EVERY.join(', ')}`)
        await change({ breaks: minutes as number })
      }
    },
    load: { run: () => window.api.extLoad(ext.id) },
    /** The same, for a page that wants to know when it changes. */
    saved: { run: () => window.api.extLoad(ext.id) },
    save: { run: async (value) => { await window.api.extSave(ext.id, value); saved(ext.id, value, me) } },
    toast: { run: (text) => toast(`${name}: ${oneLine(str(text, 'The text', 200))}`) }
  } satisfies Record<string, Method>))
}

export const panelUrl = (ext: ExtensionInfo, page: string): string =>
  `ext://${ext.id}/${page}?${new URLSearchParams({ v: ext.rev, theme: JSON.stringify({ type: theme.value.type, vars: cssVars(theme.value) }) })}`

/** Answers one panel. The panel runs in a sandboxed frame and can only send messages. */
export function connect(frame: Ref<HTMLIFrameElement | undefined>, ext: ExtensionInfo, shown: () => boolean): void {
  const manifest = ext.manifest!
  const watched = new Set<string>()
  const me = { id: ext.id, saved: (data: unknown): void => { if (watched.has('saved')) post({ event: 'saved', data }) } }
  const methods = methodsFor(ext, manifest.name, me)
  // The frame has no origin of its own, so there is no origin to name here.
  const post = (m: object): void => frame.value?.contentWindow?.postMessage(JSON.parse(JSON.stringify({ claudus: 1, ...m })), '*')

  async function answer(method: string, args: unknown[]): Promise<unknown> {
    const event = method === 'watch' ? String(args[0]) : ''
    const m = methods.get(event || method)
    if (!m || (event && !['agents', 'changes', 'breaks', 'saved'].includes(event))) throw new Error(`Claudus has no "${event || method}"`)
    if (m.needs && !manifest.permissions.includes(m.needs)) throw new Error(`Add "${m.needs}" to "permissions" in claudus.json to use this`)
    if (!event) return m.run(...args)
    watched.add(event)
    post({ event, data: await m.run() })
  }
  const listen = (e: MessageEvent): void => {
    if (!frame.value || e.source !== frame.value.contentWindow) return
    const m = e.data as { claudus?: number; id?: unknown; method?: unknown; args?: unknown } | null
    if (m?.claudus !== 1 || typeof m.id !== 'number' || typeof m.method !== 'string') return
    const { id, method } = m
    answer(method, Array.isArray(m.args) ? m.args : []).then(
      (result) => post({ id, result: result ?? null }),
      (err: unknown) => post({ id, error: (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '') })
    )
  }
  onMounted(() => { addEventListener('message', listen); pages.add(me) })
  onBeforeUnmount(() => { removeEventListener('message', listen); pages.delete(me) })

  const full = manifest.permissions.includes('activity')
  watch(() => JSON.stringify(agents(full)), () => { if (watched.has('agents')) post({ event: 'agents', data: agents(full) }) })
  watch([root, () => state.git], () => { if (watched.has('changes')) post({ event: 'changes', data: changes() }) })
  watch(breaks, async () => { if (watched.has('breaks')) post({ event: 'breaks', data: await methods.get('breaks')!.run() }) })
  // It has to know before it is hidden, so that it doesn't take what happens to it then for the wish of the person.
  watch(shown, (data) => post({ event: 'shown', data }), { flush: 'sync' })
  watch(theme, (t) => post({ event: 'theme', data: { type: t.type, vars: cssVars(t) } }))
}
