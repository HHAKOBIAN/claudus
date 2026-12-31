import { open, stat, type FileHandle } from 'node:fs/promises'
import { light, parseLines, pastOf, type Before } from '../shared/chat'

/** A long conversation is on screen at once from here to the end. What was before comes a moment later. */
const TAIL = 6 * 1024 * 1024
const CHUNK = 8 * 1024 * 1024
/** Of what was before, so many lines are kept. Of older ones only the list of tasks. */
const KEPT = 4000

export type Line = ReturnType<typeof parseLines>[number]
export interface Added {
  lines: Line[]
  /** The file is another one than before, so what was read of it does not count any more. */
  anew: boolean
  /** Older lines were left out because the file is long. */
  cut: boolean
  /** These lines were before those that are known already. past: what is left of even older ones. */
  earlier?: { past?: Before }
}

/** Claude Code also keeps copies of its requests there, which can be larger than everything else. They are not even read. */
const OTHER = /^\{"type":"(?!user"|assistant"|system"|attachment")/

/** Everything up to this place in the file, without what the chat never shows. */
async function earlier(handle: FileHandle, end: number, side: boolean): Promise<{ lines: Line[]; past?: Before }> {
  const lines: Line[] = []
  let past: Before | undefined
  let rest: Buffer[] = []
  for (let at = 0; at < end;) {
    const chunk = Buffer.allocUnsafe(Math.min(CHUNK, end - at))
    const { bytesRead } = await handle.read(chunk, 0, chunk.length, at)
    if (!bytesRead) break
    at += bytesRead
    const data = chunk.subarray(0, bytesRead)
    let from = 0
    for (let to = data.indexOf(10); to >= 0; to = data.indexOf(10, from)) {
      const line = rest.length ? Buffer.concat([...rest, data.subarray(from, to)]) : data.subarray(from, to)
      rest = []
      from = to + 1
      if (OTHER.test(line.toString('latin1', 0, 40))) continue
      const [e] = parseLines(line.toString('utf8'))
      const one = e && light(e)
      if (one) lines.push(one)
    }
    rest.push(data.subarray(from))
    if (lines.length > 2 * KEPT) past = pastOf(lines.splice(0, lines.length - KEPT), side, past)
  }
  if (lines.length > KEPT) past = pastOf(lines.splice(0, lines.length - KEPT), side, past)
  return { lines, past }
}

/**
 * Reads what was added to a conversation since the last time. Gives nothing when that is nothing.
 * side: it is the one of a subagent.
 */
export function reader(file: string, side = false): () => Promise<Added | undefined> {
  let at = 0
  let seen = false
  let cut = false
  /** Where the first line begins that was read. What is before is still to be read. */
  let missing = 0
  let rest = Buffer.alloc(0)

  async function next(): Promise<Added | undefined> {
    const { size } = await stat(file)
    const anew = size < at
    if (anew) { at = 0; missing = 0; rest = Buffer.alloc(0) }
    if (size === at && seen && !missing) return undefined
    const handle = await open(file)
    try {
      if (missing) {
        const { lines, past } = await earlier(handle, missing, side)
        missing = 0
        cut = !!past
        return { lines, anew: false, cut, earlier: { past } }
      }
      let start = at
      let data: Buffer
      for (let tail = TAIL; ; tail *= 2) {
        if (!at) start = Math.max(0, size - tail)
        const chunk = Buffer.alloc(size - start)
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, start)
        data = Buffer.concat([rest, chunk.subarray(0, bytesRead)])
        // A single line can be longer than that.
        if (at || !start || data.includes(10)) break
      }
      const first = !at && start ? data.indexOf(10) + 1 : 0
      const read = start + data.length - rest.length
      if (!at) { missing = first ? start + first : 0; cut = !!missing }
      data = data.subarray(first)
      at = read
      const end = data.lastIndexOf(10) + 1
      rest = Buffer.from(data.subarray(end))
      seen = true
      return { lines: parseLines(data.subarray(0, end).toString('utf8')), anew, cut }
    } finally {
      await handle.close()
    }
  }
  // Two at once would both read the same lines.
  let last: Promise<unknown> = Promise.resolve()
  return () => {
    const mine = last.then(next, next)
    last = mine
    return mine
  }
}
