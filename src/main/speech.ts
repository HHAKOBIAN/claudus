import { app, net } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { mkdir, open, readFile, readdir, rename, rm, statfs } from 'node:fs/promises'
import { availableParallelism, constants, homedir, setPriority } from 'node:os'
import { join, relative } from 'node:path'
import { isLanguage, megabytes, parseHeard, RATE, SPEECH_FROM, SPEECH_MODELS, speechModel, wavHead, type Heard, type Speech, type SpeechModel, type SpeechModelId } from '../shared/speech'
import { inUserData } from './store'

const win = process.platform === 'win32'
/** An M chip: its graphics chip does the work, many times faster than a processor. */
const quick = process.platform === 'darwin' && process.arch === 'arm64'
const home = process.env.CLAUDUS_HOME ?? homedir()
const own = (): string => inUserData('speech')

/** whisper-cli of whisper.cpp comes with the app. scripts/speech.mjs builds it. */
const kit = (): string => app.isPackaged
  ? join(process.resourcesPath, 'speech')
  : join(app.getAppPath(), 'speech', `${{ darwin: 'mac', win32: 'win' }[process.platform as string] ?? 'linux'}-${process.arch}`)
const program = (): string => join(kit(), win ? 'whisper-cli.exe' : 'whisper-cli')

// ---- Models ----

/** For the tests: a small model from this computer in place of the real ones. */
const instead = JSON.parse(process.env.CLAUDUS_SPEECH ?? '{}') as { from?: string; size?: number; sha256?: string }
const model = (id: SpeechModelId): SpeechModel => ({ ...speechModel(id), ...(instead.size ? { size: instead.size, sha256: instead.sha256! } : {}) })

/** Where other programs, and Claude itself, usually put them. A big download is not worth doing twice. */
function places(): string[] {
  const hub = join(process.env.HF_HOME ?? join(home, '.cache', 'huggingface'), 'hub', 'models--ggerganov--whisper.cpp', 'snapshots')
  let shots: string[] = []
  try { shots = readdirSync(hub).map((d) => join(hub, d)) } catch { /* Not used here. */ }
  return [join(home, '.cache', 'whisper-models'), join(home, '.cache', 'whisper.cpp'), join(home, '.cache', 'whisper'), join(home, 'whisper.cpp', 'models'), join(home, 'models'), ...shots]
}
const has = (path: string, size: number): boolean => {
  try { return statSync(path).size === size } catch { return false }
}
function find(id: SpeechModelId): Speech['there'][number] | undefined {
  const m = model(id)
  const mine = join(own(), m.file)
  if (has(mine, m.size)) return { id, path: mine, own: true }
  for (const dir of places()) {
    for (const [file, size] of [[m.file, m.size], ...Object.entries(m.also)] as [string, number][]) {
      if (has(join(dir, file), size)) return { id, path: join(dir, file), own: false }
    }
  }
}

let tell: (s: Speech) => void = () => {}
let loading: Speech['loading'] = null
let error = ''
let stop: AbortController | undefined
export const status = (): Speech => ({ able: existsSync(program()), quick, there: SPEECH_MODELS.flatMap((m) => find(m.id) ?? []), loading, error })
export const start = (listener: (s: Speech) => void): void => void (tell = listener)
const changed = (): void => tell(status())

const reason = (e: unknown): string => {
  const { message = '', code = '' } = e as NodeJS.ErrnoException
  if (code === 'ENOSPC') return 'There is not enough free space for it.'
  if (/^net::|ENOTFOUND|ECONN|ETIMEDOUT|fetch failed/i.test(message)) return 'The connection to huggingface.co was lost. What arrived is kept, so try again.'
  return message || 'The download stopped.'
}

/** Gets a model. One that stopped half way goes on where it was. */
export async function get(id: SpeechModelId): Promise<void> {
  if (loading || find(id)) return changed()
  const m = model(id)
  const to = join(own(), m.file)
  const part = `${to}.part`
  const aborted = (stop = new AbortController()).signal
  loading = { id, share: 0 }
  error = ''
  changed()
  let told = 0
  const clock = setInterval(() => {
    if (!loading || loading.share === told) return
    told = loading.share
    changed()
  }, 250)
  try {
    await mkdir(own(), { recursive: true })
    const { bavail, bsize } = await statfs(own())
    if (bavail * bsize < m.size + 3e8) throw new Error(`It needs ${megabytes(m.size)} of free space, and there is less than that.`)
    const out = await open(part, 'a+')
    try {
      let hash = createHash('sha256')
      let done = 0
      for await (const chunk of out.createReadStream({ start: 0, autoClose: false })) { hash.update(chunk as Buffer); done += (chunk as Buffer).length }
      if (done < m.size) {
        const r = await net.fetch(new URL(m.file, instead.from ?? SPEECH_FROM).toString(), { signal: aborted, credentials: 'omit', headers: done ? { Range: `bytes=${done}-` } : {} })
        if (!r.ok || !r.body) throw new Error(`huggingface.co did not send it (error ${r.status}). Try again later.`)
        // Not every server goes on in the middle.
        if (done && r.status !== 206) {
          await out.truncate(0)
          hash = createHash('sha256')
          done = 0
        }
        for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
          await out.write(chunk)
          hash.update(chunk)
          done += chunk.length
          loading = { id, share: Math.min(1, done / m.size) }
          if (done > m.size) break
        }
      }
      if (done < m.size) throw new Error('net:: ended early')
      if (hash.digest('hex') !== m.sha256) throw Object.assign(new Error('What arrived is not the file it should be, so it was deleted. Try again.'), { spoilt: true })
    } finally {
      await out.close()
    }
    await rename(part, to)
  } catch (e) {
    if (aborted.aborted || (e as { spoilt?: true }).spoilt) await rm(part, { force: true })
    if (!aborted.aborted) error = reason(e)
  } finally {
    clearInterval(clock)
    loading = null
    stop = undefined
    changed()
  }
}
export const cancel = (): void => stop?.abort()

/** Only what Claudus got itself. */
export async function remove(id: SpeechModelId): Promise<void> {
  const file = join(own(), model(id).file)
  await Promise.all([rm(file, { force: true }), rm(`${file}.part`, { force: true })])
  changed()
}

// ---- Writing down what is said ----

const running = new Map<string, ChildProcess | null>()
/** One after the other: each takes all the computer can give. */
let turn: Promise<unknown> = Promise.resolve()

/**
 * data: 16-bit sound of one channel. job: a name for it, to stop it with. progress: from 0 to 1.
 * Gives null when it was stopped.
 */
export function listen(job: string, data: Uint8Array, id: SpeechModelId, languages: string[], progress: (share: number) => void): Promise<Heard | null> {
  running.set(job, null)
  const mine = turn.then(() => write(job, data, id, languages.filter(isLanguage), progress)).finally(() => running.delete(job))
  turn = mine.catch(() => {})
  return mine
}
export function hush(which: (job: string) => boolean): void {
  for (const [job, child] of running) {
    if (!which(job)) continue
    running.delete(job)
    child?.kill()
  }
}

async function write(job: string, data: Uint8Array, id: SpeechModelId, languages: string[], progress: (share: number) => void): Promise<Heard | null> {
  if (!running.has(job)) return null
  const found = find(id)
  if (!found) throw new Error('The language model is not on this computer any more. Get it again in the settings.')
  const dir = own()
  await mkdir(dir, { recursive: true })
  // Left over from a crash.
  for (const f of await readdir(dir)) if (/^sound-/.test(f)) await rm(join(dir, f), { force: true })
  const name = `sound-${randomUUID()}`
  try {
    const file = await open(join(dir, `${name}.wav`), 'w')
    try {
      await file.write(wavHead(data.byteLength, RATE))
      await file.write(data)
    } finally {
      await file.close()
    }
    const hear = async (language: string): Promise<Heard | null> => {
      if (!(await run(job, dir, found.path, name, language, progress))) return null
      return parseHeard(await readFile(join(dir, `${name}.json`), 'utf8'))
    }
    // With one language there is nothing to find out, and with several, Whisper finds out which of all it knows this is.
    const heard = await hear(languages.length === 1 ? languages[0] : 'auto')
    if (!heard || !heard.lines.length || !languages.length || languages.includes(heard.language)) return heard
    return await hear(languages[0])
  } finally {
    await Promise.all(['wav', 'json'].map((e) => rm(join(dir, `${name}.${e}`), { force: true })))
  }
}

/** Resolves to false when it was stopped. */
function run(job: string, cwd: string, path: string, name: string, language: string, progress: (share: number) => void): Promise<boolean> {
  // On Windows this program only understands plain letters in a path, and a user name can have others. From here, the way
  // to the files does not lead through that folder.
  const from = (file: string): string => (win ? relative(cwd, file) : file)
  return new Promise((resolve, reject) => {
    // It can have been stopped while its file was written.
    if (!running.has(job)) return resolve(false)
    const threads = Math.max(2, Math.min(8, Math.ceil(availableParallelism() / 2)))
    const child = spawn(program(), [
      '-m', from(path), '-f', `${name}.wav`, '-of', name, '-oj', '-l', language, '-t', String(threads), '-sns', '-np', '-pp',
      // Word by word, because it puts several sentences together and only tells when the first of them begins.
      '-ml', '1', '-sow',
      // Without this, Whisper makes up sentences where nobody speaks. Only long silences (2 seconds) are cut out: without the
      // short ones, sentences run into each other and lose their full stops.
      '--vad', '-vm', from(join(kit(), 'voice.bin')), '-vp', '200', '-vsd', '2000'
    ], { cwd, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    running.set(job, child)
    let said = ''
    child.stderr.setEncoding('utf8').on('data', (d: string) => {
      said = (said + d).slice(-4000)
      const share = [...said.matchAll(/progress =\s*(\d+)%/g)].at(-1)?.[1]
      if (share) progress(Number(share) / 100)
    })
    child.on('spawn', () => {
      // The person goes on working meanwhile.
      try { setPriority(child.pid!, constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* It only takes a little more. */ }
    })
    child.on('error', reject)
    child.on('close', (code, signal) => {
      if (!running.has(job)) return resolve(false)
      if (code === 0) return resolve(true)
      // It uses instructions that every processor since about 2015 has.
      const old = signal === 'SIGILL' || code === 0xc000001d
      reject(new Error(old ? 'The processor of this computer is too old to write down speech.' : `Whisper could not write down the sound (${signal ?? code}). ${said.split('\n').filter((l) => /error|fail/i.test(l)).at(-1) ?? ''}`.trim()))
    })
  })
}
