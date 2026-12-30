import { onBeforeUnmount, onMounted, watch, type Ref } from 'vue'
import type { ExtensionInfo, Permission } from '../../shared/extensions'
import { bucketOf, displayName, keyOf } from '../../shared/sessions'
import { cssVars } from '../../shared/theme'
import { EFFORTS, MODELS, PERMISSION_MODES } from '../../shared/types'
import { newChat } from './chat'
import { openFile } from './docs'
import { theme } from './settings'
import { toConversation } from './mention'
import { root, state, toast } from './store'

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
const agents = (): object[] =>
  state.sessions.map((s) => ({
    id: keyOf(s), name: displayName(s), group: bucketOf(s), folder: s.cwd, waitingFor: s.waitingFor ?? null, startedAt: s.startedAt
  }))
const changes = (): object => ({ folder: root.value, branch: state.git.branch, files: state.git.changes.map((c) => ({ ...c })) })

/** Everything a panel can ask for. Nothing here starts Claude: the person always presses Enter or Start. */
function methodsFor(ext: ExtensionInfo, name: string, me: object): Map<string, Method> {
  return new Map<string, Method>(Object.entries({
    agents: { needs: 'agents', run: agents },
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
export function connect(frame: Ref<HTMLIFrameElement | undefined>, ext: ExtensionInfo): void {
  const manifest = ext.manifest!
  const watched = new Set<string>()
  const me = { id: ext.id, saved: (data: unknown): void => { if (watched.has('saved')) post({ event: 'saved', data }) } }
  const methods = methodsFor(ext, manifest.name, me)
  // The frame has no origin of its own, so there is no origin to name here.
  const post = (m: object): void => frame.value?.contentWindow?.postMessage(JSON.parse(JSON.stringify({ claudus: 1, ...m })), '*')

  async function answer(method: string, args: unknown[]): Promise<unknown> {
    const event = method === 'watch' ? String(args[0]) : ''
    const m = methods.get(event || method)
    if (!m || (event && !['agents', 'changes', 'saved'].includes(event))) throw new Error(`Claudus has no "${event || method}"`)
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

  watch(() => JSON.stringify(agents()), () => { if (watched.has('agents')) post({ event: 'agents', data: agents() }) })
  watch([root, () => state.git], () => { if (watched.has('changes')) post({ event: 'changes', data: changes() }) })
  watch(theme, (t) => post({ event: 'theme', data: { type: t.type, vars: cssVars(t) } }))
}
