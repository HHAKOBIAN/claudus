import { AudioSampleSink, BlobSource, Input, MATROSKA, MP4, OGG, QTFF, WEBM, type InputAudioTrack } from 'mediabunny'
import { LONGEST, RATE } from '../../shared/speech'

/** Makes sound of any rate one of 16000 values a second. Each value is a mean of those around it, so that high sounds don't come back as noise. */
const REACH = 3
const STEPS = 64
const curve = (width: number): Float32Array<ArrayBuffer> => Float32Array.from({ length: Math.ceil(REACH * width * STEPS) + 2 }, (_, i) => {
  const x = i / STEPS / width
  return x >= REACH ? 0 : (x ? Math.sin(Math.PI * x) / (Math.PI * x) : 1) * Math.cos((Math.PI * x) / REACH / 2) ** 2
})

async function add(track: InputAudioTrack, to: Float32Array, progress: (seconds: number) => void, stopped: () => boolean): Promise<void> {
  let rate = 0
  let shape = new Float32Array()
  let reach = 0
  let part = new Float32Array()
  let one = new Float32Array()
  const end = to.length / RATE
  for await (const s of new AudioSampleSink(track).samples(0, end)) {
    try {
      if (stopped()) return
      if (s.sampleRate !== rate) {
        rate = s.sampleRate
        const width = Math.max(1, RATE / rate)
        shape = curve(width)
        // So that everything together is as loud as before.
        let sum = 0
        for (let d = -REACH * width; d < REACH * width; d += RATE / rate) sum += shape[Math.round(Math.abs(d) * STEPS)] ?? 0
        shape = shape.map((v) => v / sum)
        reach = REACH * width
      }
      const n = s.numberOfFrames
      if (one.length < n) [one, part] = [new Float32Array(n), new Float32Array(n)]
      one.fill(0, 0, n)
      for (let planeIndex = 0; planeIndex < s.numberOfChannels; planeIndex++) {
        s.copyTo(part.subarray(0, n), { planeIndex, format: 'f32-planar' })
        for (let i = 0; i < n; i++) one[i] += part[i] / s.numberOfChannels
      }
      for (let i = 0; i < n; i++) {
        const at = (s.timestamp + i / rate) * RATE
        const last = Math.min(to.length - 1, Math.floor(at + reach))
        for (let k = Math.max(0, Math.ceil(at - reach)); k <= last; k++) to[k] += one[i] * shape[Math.round(Math.abs(at - k) * STEPS)]
      }
      progress(s.timestamp)
    } finally {
      s.close()
    }
  }
}

/** silent: nothing in it is loud enough to be a voice. cut: only its first hour. */
export interface Sound { data: Uint8Array; silent: boolean; cut: boolean }
/**
 * The sound of a video as 16-bit values, read bit by bit, so that a long one fits in the memory too. A screen recording can
 * have the microphone and the computer's own sound beside each other, and then this has both.
 * Null: it has no sound, or none that can be read.
 */
export async function readSound(file: Blob, progress: (share: number) => void, stopped: () => boolean): Promise<Sound | null> {
  using input = new Input({ formats: [MP4, QTFF, WEBM, MATROSKA, OGG], source: new BlobSource(file) })
  const tracks: InputAudioTrack[] = []
  for (const t of await input.getAudioTracks()) if (await t.canDecode()) tracks.push(t)
  if (!tracks.length) return null
  const seconds = Math.max(...(await Promise.all(tracks.map((t) => t.computeDuration()))))
  const length = Math.min(seconds, LONGEST)
  const sum = new Float32Array(Math.ceil(length * RATE))
  for (const [i, t] of tracks.entries()) await add(t, sum, (at) => progress((i + at / length) / tracks.length), stopped)
  if (stopped()) return null
  const out = new Int16Array(sum.length)
  let top = 0
  for (let i = 0; i < sum.length; i++) {
    const v = Math.max(-1, Math.min(1, sum[i]))
    if (Math.abs(v) > top) top = Math.abs(v)
    out[i] = v * 32767
  }
  return { data: new Uint8Array(out.buffer), silent: top < 0.003, cut: seconds > LONGEST + 1 }
}
/** Only looks at the beginning of the file. */
export async function hasSound(file: Blob): Promise<boolean> {
  try {
    using input = new Input({ formats: [MP4, QTFF, WEBM, MATROSKA, OGG], source: new BlobSource(file) })
    return (await input.getAudioTracks()).length > 0
  } catch {
    return false
  }
}
