import { choose, clock, GAP, moments, most, sheet, tokensOf, type Sample } from '../../shared/video'

/** What was seen in a video. tokens: about as many as the pictures take. */
export interface Seen { length: string; width: number; height: number; pictures: number; sheets: string[]; tokens: number }

/** Looking for the moments that matter stops after this long. The pictures that go along are taken afterwards. */
const PATIENCE = 8000
const [GRID_W, GRID_H] = [48, 27]

function once(v: HTMLVideoElement, name: string, start: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const end = (fn: () => void) => (): void => { clearTimeout(timer); v.removeEventListener(name, ok); v.removeEventListener('error', bad); fn() }
    const ok = end(resolve)
    const bad = end(() => reject(new Error('Claudus can’t read this video. MP4, MOV and WebM usually work.')))
    const timer = setTimeout(end(() => reject(new Error('Reading this video takes too long. A shorter one, or one with a smaller picture, may work.'))), 20000)
    v.addEventListener(name, ok)
    v.addEventListener('error', bad)
    start()
  })
}
/** Does something that changes the picture, and waits for the picture of that time. The browser says "seeked" a moment too early now and then, and the picture before would be taken. */
async function picture(v: HTMLVideoElement, to: number, change: () => Promise<void>): Promise<void> {
  let id = 0
  const there = new Promise<void>((resolve) => {
    // One that is later than asked for still belongs to the place before.
    const wait = (): void => { id = v.requestVideoFrameCallback((_, frame) => (frame.mediaTime <= to + 0.1 ? resolve() : wait())) }
    wait()
  })
  try {
    await change()
    // A window that is not drawn may never get one, so this goes on after a while.
    await Promise.race([there, new Promise((r) => setTimeout(r, 250))])
  } finally {
    v.cancelVideoFrameCallback(id)
  }
}
const jump = async (v: HTMLVideoElement, to: number): Promise<void> => {
  if (Math.abs(v.currentTime - to) < 0.001 && v.readyState >= 2) return
  await picture(v, to, () => once(v, 'seeked', () => (v.currentTime = to)))
}

/** Turns a video into sheets of pictures, on this computer. progress: from 0 to 1. */
export async function readVideo(file: File, progress: (share: number) => void, stopped: () => boolean): Promise<Seen | null> {
  const v = document.createElement('video')
  const url = URL.createObjectURL(file)
  v.muted = true
  v.preload = 'auto'
  try {
    await picture(v, Infinity, () => once(v, 'loadeddata', () => (v.src = url)))
    // A recording from a browser does not say how long it is until its end was seen.
    if (!Number.isFinite(v.duration)) await once(v, 'seeked', () => (v.currentTime = 1e7))
    const seconds = Number.isFinite(v.duration) ? v.duration : v.currentTime
    const { videoWidth: width, videoHeight: height } = v
    if (!width || !height || !seconds) throw new Error('This file has sound and no picture, so there is nothing to show to Claude.')

    const count = most(seconds)
    const small = new OffscreenCanvas(GRID_W, GRID_H).getContext('2d', { willReadFrequently: true })!
    const samples: Sample[] = []
    const all = moments(seconds, count)
    const from = performance.now()
    for (const [i, at] of all.entries()) {
      if (stopped()) return null
      if (i >= count && performance.now() - from > PATIENCE) break
      await jump(v, at)
      small.drawImage(v, 0, 0, GRID_W, GRID_H)
      const { data } = small.getImageData(0, 0, GRID_W, GRID_H)
      samples.push({ at, look: Float32Array.from({ length: GRID_W * GRID_H }, (_, p) => 0.3 * data[p * 4] + 0.59 * data[p * 4 + 1] + 0.11 * data[p * 4 + 2]) })
      progress(0.7 * Math.max(i / all.length, Math.min(1, (performance.now() - from) / PATIENCE) * Math.min(1, i / count)))
    }

    const times = choose(samples, count)
    const { columns, rows, w, h, bar } = sheet(width, height)
    const sheets: string[] = []
    let tokens = 0
    for (let i = 0; i < times.length; i += columns * rows) {
      const here = times.slice(i, i + columns * rows)
      const [across, down] = [Math.min(columns, here.length), Math.ceil(here.length / columns)]
      const canvas = new OffscreenCanvas(across * (w + GAP) - GAP, down * (h + bar + GAP) - GAP)
      const c = canvas.getContext('2d')!
      c.fillStyle = '#000'
      c.fillRect(0, 0, canvas.width, canvas.height)
      for (const [k, at] of here.entries()) {
        if (stopped()) return null
        await jump(v, at)
        const [x, y] = [(k % columns) * (w + GAP), Math.floor(k / columns) * (h + bar + GAP)]
        c.drawImage(v, x, y + bar, w, h)
        const label = seconds < 60 ? `${clock(at)}.${Math.floor((at % 1) * 10)}` : clock(at)
        c.font = `600 ${Math.round(bar * 0.7)}px sans-serif`
        c.fillStyle = '#fff'
        c.fillText(label, x + bar * 0.3, y + bar * 0.75)
        progress(0.7 + (0.3 * (i + k + 1)) / times.length)
      }
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 })
      sheets.push(await window.api.pasteImage(new Uint8Array(await blob.arrayBuffer()), 'image/jpeg'))
      tokens += tokensOf(canvas.width, canvas.height)
    }
    return { length: clock(Math.max(1, Math.round(seconds))), width, height, pictures: times.length, sheets, tokens }
  } finally {
    v.removeAttribute('src')
    v.load()
    URL.revokeObjectURL(url)
  }
}
