import { spawn, type ChildProcess } from 'node:child_process'
import type { EslintMessage } from '../shared/linters'

/**
 * Runs in Node, in the folder with the settings, with the ESLint of the project. Starting it takes longer than all of its
 * work, so it stays open and answers one question after the other.
 */
const CODE = `
const { createRequire } = require('node:module')
const { join } = require('node:path')
const at = process.argv[1]
const cwd = process.cwd()
const made = {}
async function get(fix) {
  if (made[fix]) return made[fix]
  const lib = createRequire(join(at, 'package.json'))(at)
  const ESLint = lib.loadESLint ? await lib.loadESLint({ cwd }) : lib.ESLint
  return (made[fix] = new ESLint({ cwd, fix }))
}
/** Up to version 8 it takes every file for plain JavaScript, unless something else is set to read it. */
async function knows(e, file, config) {
  if (e.constructor.configType === 'flat') return !!config
  return /\\.(c|m)?jsx?$/.test(file) || (/\\.((c|m)?tsx?|vue|svelte|astro)$/.test(file) && !!config && !!config.parser)
}
async function answer({ file, text, fix }) {
  const e = await get(fix)
  if (await e.isPathIgnored(file)) return { messages: [] }
  const config = await e.calculateConfigForFile(file)
  if (!(await knows(e, file, config))) return { messages: [] }
  const results = await e.lintText(text, { filePath: file, warnIgnored: false })
  const urls = {}
  const meta = e.getRulesMetaForResults(results)
  for (const [rule, m] of Object.entries(meta)) if (m && m.docs && m.docs.url) urls[rule] = m.docs.url
  const rules = Object.entries(config.rules || {}).filter(([, v]) => { const n = Array.isArray(v) ? v[0] : v; return n && n !== 'off' }).map(([k]) => k)
  return { messages: results[0] ? results[0].messages : [], output: results[0] && results[0].output, urls, rules }
}
let last = Promise.resolve()
process.on('message', (q) => {
  last = last.then(() => answer(q)).then((a) => process.send({ id: q.id, ...a }), (e) => process.send({ id: q.id, failed: String((e && e.message) || e) }))
})
process.on('disconnect', () => process.exit())
// A rule that leaves something behind must not end it.
process.on('unhandledRejection', () => {})
`

export interface Answer { messages: EslintMessage[]; output?: string; urls?: Record<string, string>; rules?: string[] }
interface Open { child: ChildProcess; stamp: string; used: number; waiting: Map<number, (a: Answer | Error) => void>; idle?: NodeJS.Timeout }

const open = new Map<string, Open>()
const MOST = 2
const IDLE = 5 * 60_000
const LIMIT = 60_000
let serial = 0

function close(key: string, why = 'ESLint was ended'): void {
  const s = open.get(key)
  if (!s) return
  open.delete(key)
  clearTimeout(s.idle)
  for (const done of s.waiting.values()) done(new Error(why))
  s.child.kill()
}
export const closeAll = (): void => [...open.keys()].forEach((k) => close(k))

/** stamp: changes with the settings and with the version, and then it starts again. */
function start(key: string, stamp: string, node: string, pack: string, cwd: string, env: NodeJS.ProcessEnv): Open {
  const before = open.get(key)
  if (before?.stamp === stamp) return before
  close(key)
  // Each one can take a lot of memory. The one that was used longest ago makes room.
  const calm = [...open].filter(([, s]) => !s.waiting.size).sort(([, a], [, b]) => a.used - b.used)
  if (open.size >= MOST && calm.length) close(calm[0][0])
  const child = spawn(node, ['-e', CODE, pack], { cwd, env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] })
  const s: Open = { child, stamp, used: Date.now(), waiting: new Map() }
  let said = ''
  child.stderr?.on('data', (d) => (said = (said + String(d)).slice(-4000)))
  child.on('message', (a: Answer & { id: number; failed?: string }) => {
    const done = s.waiting.get(a.id)
    s.waiting.delete(a.id)
    done?.(a.failed ? new Error(a.failed) : a)
  })
  const gone = (why: string): void => {
    if (open.get(key) === s) close(key, why)
  }
  child.on('error', (e) => gone(e.message))
  child.on('exit', () => gone(said.split('\n').find((l) => /error/i.test(l))?.trim() || 'ESLint ended by itself'))
  open.set(key, s)
  return s
}

export function ask(q: { node: string; pack: string; cwd: string; stamp: string; env: NodeJS.ProcessEnv; file: string; text: string; fix: boolean }): Promise<Answer> {
  const key = `${q.pack}\0${q.cwd}`
  const s = start(key, q.stamp, q.node, q.pack, q.cwd, q.env)
  const id = ++serial
  s.used = Date.now()
  clearTimeout(s.idle)
  return new Promise<Answer>((yes, no) => {
    const timer = setTimeout(() => close(key, 'ESLint took longer than a minute'), LIMIT)
    s.waiting.set(id, (a) => {
      clearTimeout(timer)
      if (!s.waiting.size && open.get(key) === s) s.idle = setTimeout(() => close(key), IDLE)
      if (a instanceof Error) no(a)
      else yes(a)
    })
    s.child.send({ id, file: q.file, text: q.text, fix: q.fix }, (e) => { if (e) close(key, e.message) })
  })
}
