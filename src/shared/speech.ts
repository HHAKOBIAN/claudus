/** What is said in a video, written down by Whisper on this computer. */

/** ask: offered once a video with sound is added. on: written down. off: only the pictures. */
export type SpeechUse = 'ask' | 'on' | 'off'

/**
 * The languages Whisper can write down, with how many of a hundred words the smallest and the largest of our models get
 * wrong. From the paper about Whisper, table 13 (FLEURS): https://arxiv.org/abs/2212.04356. For Chinese, Japanese and Thai
 * these are characters. Languages in which even the largest one gets more than half wrong are left out.
 */
const RATES: Record<string, [small: number, large: number]> = {
  af: [61.1, 36.7], ar: [30.6, 16], az: [49.1, 23.4], be: [75.1, 45.4], bg: [37.3, 14.6], bs: [39.4, 15.7], ca: [16.2, 7.3], zh: [20.8, 14.7],
  cs: [37.6, 13.3], cy: [59.3, 33], da: [32.8, 13.8], de: [10.2, 4.5], el: [30.8, 12.5], en: [6.1, 4.2], es: [5.6, 3], et: [51.3, 21.9],
  fa: [55.8, 32.9], fi: [24, 9.7], tl: [27.7, 13.8], fr: [15, 8.3], gl: [30.2, 15.4], he: [44.4, 27.1], hi: [38.4, 21.5], hr: [33.4, 13.4],
  hu: [38.9, 17], hy: [86.6, 44.6], id: [16.3, 7.1], is: [72.6, 38.2], it: [9.8, 4], ja: [12, 5.3], kk: [70.3, 37.7], kn: [100.4, 37],
  ko: [19.6, 14.3], lt: [65.6, 28.1], lv: [53.2, 23.1], mi: [59.5, 38.5], mk: [36.9, 16.5], mr: [60.2, 38.3], ms: [18.9, 8.7], ne: [69.5, 47.1],
  nl: [16.4, 6.7], no: [24.2, 9.5], pl: [14.7, 5.4], pt: [7.3, 4.3], ro: [29.8, 14.4], ru: [11.4, 5.6], sk: [33.3, 11.7], sl: [49.3, 23.1],
  sr: [42.2, 33.9], sv: [20.8, 8.5], sw: [73.7, 39.3], ta: [35.2, 17.5], th: [21.9, 11.5], tr: [15.9, 8.4], uk: [19.3, 8.6], ur: [37.3, 22.6], vi: [21.2, 10.3]
}
const names = new Intl.DisplayNames('en', { type: 'language' })
export const languageName = (code: string): string => names.of(code) ?? code
export const LANGUAGES = Object.keys(RATES).map((code) => ({ code, name: languageName(code) })).sort((a, b) => a.name.localeCompare(b.name))
export const isLanguage = (v: unknown): v is string => typeof v === 'string' && Object.hasOwn(RATES, v)
/** Even the largest model gets every third word wrong. */
export const isHard = (code: string): boolean => (RATES[code]?.[1] ?? 0) > 30
/** What this computer is set to, to start with something: ["fr-FR", "en"] gives French and English. */
export const usualLanguages = (tags: readonly string[]): string[] =>
  [...new Set(tags.map((t) => t.toLowerCase().split('-')[0].replace(/^(nb|nn)$/, 'no').replace(/^fil$/, 'tl')))].filter(isLanguage).slice(0, 3)

export type SpeechModelId = 'small' | 'turbo' | 'large'
export interface SpeechModel { id: SpeechModelId; name: string; about: string; file: string; size: number; sha256: string; /** The same model, stored more exactly. Someone may have one of these already. Its size tells that it is complete. */ also: Record<string, number> }
export const SPEECH_MODELS: SpeechModel[] = [
  {
    id: 'small', name: 'Fast', about: 'Good for English, Spanish, Portuguese, Italian, German, Russian and Japanese.', file: 'ggml-small-q5_1.bin',
    size: 190085487, sha256: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb',
    also: { 'ggml-small-q8_0.bin': 264464607, 'ggml-small.bin': 487601967 }
  },
  {
    id: 'turbo', name: 'Accurate', about: 'Fewer mistakes, in many more languages.', file: 'ggml-large-v3-turbo-q5_0.bin',
    size: 574041195, sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2',
    also: { 'ggml-large-v3-turbo-q8_0.bin': 874188075, 'ggml-large-v3-turbo.bin': 1624555275 }
  },
  {
    id: 'large', name: 'Most accurate', about: 'For languages that are hard for the others. The slowest one.', file: 'ggml-large-v3-q5_0.bin',
    size: 1081140203, sha256: 'd75795ecff3f83b5faa89d1900604ad8c780abd5739fae406de19f23ecd98ad1',
    also: { 'ggml-large-v3.bin': 3095033483 }
  }
]
export const speechModel = (id: SpeechModelId): SpeechModel => SPEECH_MODELS.find((m) => m.id === id)!
/** The version of the files that the checksums above belong to. */
export const SPEECH_FROM = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/'

/** Which model suits these languages. quick: a Mac with an M chip, where the graphics chip does the work. */
export function adviseModel(languages: readonly string[], quick: boolean): SpeechModelId {
  if (languages.some(isHard)) return 'large'
  const easy = languages.length > 0 && languages.every((l) => (RATES[l]?.[0] ?? 100) <= 12)
  return easy && !quick ? 'small' : 'turbo'
}

/** What the window knows about it. */
export interface Speech {
  /** This copy of Claudus has the program for it. */
  able: boolean
  quick: boolean
  /** Models on this computer. own: Claudus got it, so Claudus can remove it. */
  there: { id: SpeechModelId; path: string; own: boolean }[]
  /** The one that is on its way, and how much of it arrived, 0 to 1. */
  loading: { id: SpeechModelId; share: number } | null
  error: string
}
export const NO_SPEECH: Speech = { able: false, quick: false, there: [], loading: null, error: '' }

/** What was heard. language: a code, empty when nobody speaks. */
export interface Heard { language: string; lines: Line[] }
export interface Line { /** In seconds. */ at: number; text: string }

/** How long it takes to say this at most, in seconds. One sign of Chinese, Japanese or Thai is a syllable or more. */
const longest = (text: string): number => 0.5 + [...text].reduce((n, c) => n + (c < '\u0e00' ? 0.1 : 0.4), 0)
const ENDED = /(?<!\b(?:Dr|Mrs?|Ms|St|Prof))[.?!…。？！։।]["'”»)]?$/
/** "[Music]" and "(applause)" are not speech, and neither are lone dots. */
const spoken = (text: string): boolean => /[\p{L}\p{N}]/u.test(text) && !/^(?:\[[^\]]*\]|\([^)]*\)|\*[^*]*\*)$/.test(text)

/** The answer of whisper-cli with "--output-json", word by word. Each sentence becomes a line, with the time it begins. */
export function parseHeard(json: string): Heard {
  const o = JSON.parse(json) as { result?: { language?: string }; transcription?: { offsets?: { from?: number; to?: number }; text?: string }[] }
  const lines: (Line & { to: number })[] = []
  for (const t of o.transcription ?? []) {
    const text = (t.text ?? '').replace(/\s+/g, ' ').trim()
    const last = lines.at(-1)
    if (!spoken(text)) {
      // A sign that stands alone, such as the "?" in French.
      if (last && /^[^\p{L}\p{N}[(*]+$/u.test(text)) last.text += ` ${text}`
      continue
    }
    const to = (t.offsets?.to ?? 0) / 1000
    // Whisper counts a silence as part of the word before or after it.
    const at = Math.max((t.offsets?.from ?? 0) / 1000, to - longest(text))
    const pause = last ? at - last.to : 0
    if (!last || ENDED.test(last.text) || to - last.at > (/[,;:،、，]$/.test(last.text) ? 8 : 14)) lines.push({ at, to, text })
    else if (pause < 1.5) Object.assign(last, { text: `${last.text} ${text}`, to })
    // It also puts the first word of a sentence before the silence, though it is said after it.
    else if (last.text.length <= 10) Object.assign(last, { at: at - 0.3, text: `${last.text} ${text}`, to })
    else lines.push({ at, to, text })
  }
  const out: Line[] = []
  // It sometimes says one thing again and again.
  for (const { at, text } of lines) if (spoken(text) && !(out.at(-1)?.text === text && out.at(-2)?.text === text)) out.push({ at, text })
  return { language: out.length ? (o.result?.language ?? '') : '', lines: out }
}

/** 16-bit sound of one channel, as a WAV file. */
export function wavHead(bytes: number, rate: number): Uint8Array {
  const v = new DataView(new ArrayBuffer(44))
  const text = (at: number, s: string): void => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, bytes, true)
  return new Uint8Array(v.buffer)
}
export const RATE = 16000
/** Whisper listens to this much of a video. After that, the text alone would fill a good part of the context. */
export const LONGEST = 3600
export const megabytes = (size: number): string => (size >= 1e9 ? `${(size / 1e9).toFixed(1)} GB` : `${Math.round(size / 1e6)} MB`)
