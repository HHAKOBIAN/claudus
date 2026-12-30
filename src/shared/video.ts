import { isHard, languageName, type Line } from './speech'

/** Claude reads pictures and no videos. So a video goes along as sheets of pictures, with the time on each, and what is said as text. */

const ENDINGS = /\.(?:mp4|m4v|mov|webm|mkv|ogv|avi|wmv|mpe?g|3gp)$/i
export const isVideo = (name: string, type = ''): boolean => type.startsWith('video/') || ENDINGS.test(name)

export const clock = (seconds: number): string => {
  const s = Math.floor(seconds)
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60]
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`
}

/** How many pictures at most. A longer video needs more of them, and each one uses some of the plan. */
export const most = (seconds: number): number => (seconds <= 3 ? 6 : seconds <= 20 ? 12 : seconds <= 60 ? 18 : 24)

/** Moments to look at: first a few over the whole length, then more and more between them. So it can stop at any time. */
export function moments(seconds: number, first: number): number[] {
  const end = Math.max(0, seconds - 0.05)
  const count = Math.max(2, Math.min(first * 8, Math.ceil(end * 8) + 1))
  const all = Array.from({ length: count }, (_, i) => (end * i) / (count - 1))
  const out: number[] = []
  for (let step = Math.max(1, Math.floor((count - 1) / (first - 1))); ; step = Math.floor(step / 2)) {
    for (let i = 0; i < count; i += step) out.push(i)
    out.push(count - 1)
    if (step <= 1) break
  }
  return [...new Set(out)].map((i) => all[i])
}

export interface Sample { at: number; /** Its brightness on a small grid, 0 to 255. */ look: ArrayLike<number> }
/** How different two pictures are, 0 to 255. A small change in one corner, such as a menu, counts too. */
export function apart(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0
  let top = 0
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i])
    sum += d
    if (d > top) top = d
  }
  return sum / Math.max(1, a.length) + top / 16
}
/** The moments worth showing: many where a lot happens, few where nothing does, and none twice. */
export function choose(samples: Sample[], count: number): number[] {
  const all = [...samples].sort((a, b) => a.at - b.at)
  if (all.length < 2) return all.map((s) => s.at)
  const change = all.map((s, i) => (i ? apart(s.look, all[i - 1].look) : 0))
  const total = change.reduce((a, b) => a + b, 0) || 1
  const length = all[all.length - 1].at - all[0].at || 1
  let sum = 0
  const road = all.map((s, i) => (sum += (0.7 * change[i]) / total) + (0.3 * (s.at - all[0].at)) / length)
  const end = road[road.length - 1]
  const picked: number[] = []
  for (let k = 0; k < count; k++) {
    const goal = (end * k) / Math.max(1, count - 1)
    let best = 0
    for (let i = 1; i < road.length; i++) if (Math.abs(road[i] - goal) < Math.abs(road[best] - goal)) best = i
    if (!picked.includes(best)) picked.push(best)
  }
  const out: number[] = []
  for (const i of picked) if (!out.length || apart(all[i].look, all[out[out.length - 1]].look) > 0.6) out.push(i)
  return out.map((i) => all[i].at)
}

const SIDE = 2000
export const GAP = 8
/** How the pictures share a sheet. Text in them has to stay readable, and a larger sheet would be made smaller on the way. bar: the strip with the time, above each picture so that it covers nothing. */
export function sheet(width: number, height: number): { columns: number; rows: number; w: number; h: number; bar: number } {
  const columns = width >= height * 0.8 ? Math.max(2, Math.min(4, Math.floor((SIDE + GAP) / (width + GAP)))) : 4
  let w = Math.min(width, Math.floor((SIDE - GAP * (columns - 1)) / columns))
  let h = Math.round((w * height) / width)
  const bar = Math.max(20, Math.min(40, Math.round(w / 20)))
  if (h > SIDE - bar) [w, h] = [Math.round(((SIDE - bar) * width) / height), SIDE - bar]
  return { columns, rows: Math.max(1, Math.floor((SIDE + GAP) / (h + bar + GAP))), w, h, bar }
}
/** What a picture uses, as Anthropic's documentation says: one token for each 28 × 28 pixels. */
export const tokensOf = (width: number, height: number): number => Math.ceil(width / 28) * Math.ceil(height / 28)

// ---- In the message ----

/** What is said in it. none: it has no sound. quiet: nobody speaks. off: Claude does not get it. cut: only the first hour. */
export type Said = 'none' | 'quiet' | 'off' | { language: string; lines: Line[]; cut: boolean; /** Where a long text is, because a message has no room for it. */ file?: string }
/** language: its name. text: one line for each sentence, with its time. Empty when it went along as a file. */
export interface Clip { name: string; length: string; said?: { language: string; text: string } }
export interface SentClip { name: string; length: string; width: number; height: number; pictures: number; sheets: string[]; said: Said; /** Empty when it came from the clipboard. */ path: string }

export const written = (lines: readonly Line[]): string => lines.map((l) => `[${clock(l.at)}] ${l.text.replace(/\s+/g, ' ')}`).join('\n')
/** About as many as Claude counts. Letters outside of the Latin ones take more. */
export const textTokens = (text: string): number => Math.ceil([...text].reduce((n, c) => n + (c < '\u0250' ? 0.28 : 0.55), 0))
/** A new chat gets its first message as part of a command, and on Windows that can't be longer than 32767 characters. */
export const ROOM = 8000
function sound(said: Said, mention: (path: string) => string): string {
  if (said === 'none') return 'It has no sound.'
  if (said === 'quiet') return 'It has sound, but nobody speaks in it.'
  if (said === 'off') return 'The sound is not included.'
  const language = languageName(said.language)
  return [
    `This is what is said in ${said.cut ? 'the first hour of it' : 'it'}, with the time of each sentence. A program (Whisper) wrote it down, so words can be wrong, above all names and technical terms.${isHard(said.language) ? ` It often gets ${language} wrong. If something makes no sense, ask instead of guessing.` : ''}`,
    `<speech language="${quoted(language)}">`, said.file ? mention(said.file) : written(said.lines), '</speech>'
  ].join('\n')
}

const quoted = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/[\r\n\t]/g, ' ')
const plain = (s: string): string => s.replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
/** mention: writes a path so that Claude Code attaches the file. */
export function describe(c: SentClip, mention: (path: string) => string): string {
  return [
    `<video name="${quoted(c.name)}" length="${c.length}">`,
    c.sheets.map(mention).join(' '),
    `These pictures show ${c.pictures} moments of this video (${c.length} long, ${c.width} × ${c.height}), in order from left to right and top to bottom, with the time above each. There are more of them where more happens.`,
    sound(c.said, mention),
    ...(c.path ? [`If you need to look at a moment more closely, take more pictures from the video with ffmpeg, if that is installed. The video is this file:\n${c.path.replace(/[\r\n]/g, ' ')}`] : []),
    '</video>'
  ].join('\n')
}
const SENT = /\s*<video name="([^"\n]*)" length="([\d:]+)">\n([\s\S]*?)\n<\/video>/g
const SPOKEN = /\n<speech language="([^"\n]*)">\n([\s\S]*?)\n<\/speech>/
/** A message without what is only for Claude, and the videos that went with it. */
export function clipsIn(text: string): { text: string; clips: Clip[] } {
  const clips: Clip[] = []
  const rest = text.replace(SENT, (_, name: string, length: string, body: string) => {
    const said = SPOKEN.exec(body)
    clips.push({ name: plain(name), length, ...(said ? { said: { language: plain(said[1]), text: said[2].startsWith('@') ? '' : said[2] } } : {}) })
    return ''
  })
  return { text: clips.length ? rest.trim() : text, clips }
}
