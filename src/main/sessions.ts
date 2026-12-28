import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { bucketOf, keyOf, parseSessions } from '../shared/sessions'
import type { Session, SessionsUpdate } from '../shared/types'
import { configDir, ownDir } from './claude'
import { claudePath, run, shellEnv } from './env'
import { allowRoot } from './roots'
import * as subagents from './subagents'

async function claude(...args: string[]): Promise<string> {
  const { stdout } = await run(await claudePath(), args, {
    env: await shellEnv(), timeout: 15000, maxBuffer: 16 * 1024 * 1024
  })
  return stdout
}

/**
 * Where each open conversation can be reached on claude.ai. Claude Code keeps a small file for every one that runs,
 * and its list of agents doesn't have this. An older version may have no such files, and then nothing is known.
 */
async function remotes(): Promise<Map<string, string>> {
  const dir = join(await configDir(), 'sessions')
  const all = await Promise.all((await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json')).map((f) =>
    readFile(join(dir, f), 'utf8').then((t) => JSON.parse(t) as Record<string, unknown>).catch(() => ({}) as Record<string, unknown>)))
  return new Map(all.filter((x) => 'bridgeSessionId' in x).sort((a, b) => Number(a.updatedAt) - Number(b.updatedAt)).map((x) => {
    const id = x.bridgeSessionId
    return [String(x.sessionId), typeof id === 'string' && /^session_\w+$/.test(id) ? `https://claude.ai/code/${id}` : '']
  }))
}

export async function fetchSessions(): Promise<SessionsUpdate> {
  try {
    const own = ownDir()
    const sessions = parseSessions(await claude('agents', '--json', '--all')).filter((s) => s.cwd !== own)
    sessions.forEach((s) => allowRoot(s.cwd))
    const links = await remotes()
    for (const s of sessions) if (s.sessionId && bucketOf(s) !== 'ended') s.remote = links.get(s.sessionId)
    const subs = await Promise.all(sessions.map(async (s) => [s.sessionId ?? '', await subagents.list(s).catch(() => [])] as const))
    return { sessions: sessions.sort((a, b) => b.startedAt - a.startedAt), subagents: Object.fromEntries(subs.filter(([id, l]) => id && l.length)) }
  } catch (e) {
    const err = e as Error & { stderr?: string }
    return { sessions: [], error: (err.stderr?.trim() || err.message).slice(0, 400) }
  }
}

export async function stop(id: string): Promise<void> {
  if (!/^[0-9a-z-]{4,64}$/i.test(id)) throw new Error('Unknown session')
  await claude('stop', id)
}

/** Takes a finished agent off the list. Claude Code refuses when that would lose work, and says why. */
export async function remove(id: string): Promise<void> {
  if (!/^[0-9a-z-]{4,64}$/i.test(id)) throw new Error('Unknown session')
  await claude('rm', id).catch((e: Error & { stderr?: string }) => { throw new Error((e.stderr?.trim() || e.message).slice(0, 400)) })
}

/** Polls without overlapping, and slows down while the window is in the background. */
export function watch(
  isFocused: () => boolean, onUpdate: (u: SessionsUpdate) => void, onNeeds: (s: Session) => void
): { refresh: () => Promise<SessionsUpdate>; stop: () => void } {
  let before: Map<string, string> | undefined
  let timer: NodeJS.Timeout | undefined
  let running: Promise<SessionsUpdate> | undefined
  let next: Promise<SessionsUpdate> | undefined
  let stopped = false

  const ask = (): Promise<SessionsUpdate> =>
    (running = (async () => {
      const update = await fetchSessions().finally(() => (running = undefined))
      if (!stopped) {
        if (!update.error) {
          const now = new Map(update.sessions.map((s) => [keyOf(s), bucketOf(s)]))
          if (before)
            for (const s of update.sessions)
              if (now.get(keyOf(s)) === 'needs' && before.get(keyOf(s)) !== 'needs') onNeeds(s)
          before = now
        }
        onUpdate(update)
      }
      return update
    })())
  /** Never gives an answer that was already on its way: it may be older than what the caller just did. */
  const refresh = (): Promise<SessionsUpdate> => {
    if (!running) return ask()
    return (next ??= running.catch(() => {}).then(() => {
      next = undefined
      return ask()
    }))
  }

  const loop = async (): Promise<void> => {
    await refresh()
    if (!stopped) timer = setTimeout(loop, isFocused() ? 2000 : 6000)
  }
  void loop()
  return { refresh, stop: () => { stopped = true; clearTimeout(timer) } }
}
