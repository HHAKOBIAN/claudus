import { open, stat } from 'node:fs/promises'
import { parseLines } from '../shared/chat'

/** Long conversations are read from here to the end. */
const TAIL = 6 * 1024 * 1024

export type Line = ReturnType<typeof parseLines>[number]
export interface Added {
  lines: Line[]
  /** The file is another one than before, so what was read of it does not count any more. */
  anew: boolean
  /** Older lines were left out because the file is long. */
  cut: boolean
}

/** Reads what was added to a conversation since the last time. Gives nothing when that is nothing. */
export function reader(file: string): () => Promise<Added | undefined> {
  let at = 0
  let seen = false
  let cut = false
  let rest = Buffer.alloc(0)
  return async () => {
    const { size } = await stat(file)
    const anew = size < at
    if (anew) { at = 0; rest = Buffer.alloc(0) }
    if (size === at && seen) return undefined
    const start = at || Math.max(0, size - TAIL)
    const handle = await open(file)
    try {
      const chunk = Buffer.alloc(size - start)
      const { bytesRead } = await handle.read(chunk, 0, chunk.length, start)
      let data = Buffer.concat([rest, chunk.subarray(0, bytesRead)])
      if (!at && start) {
        cut = true
        data = data.subarray(data.indexOf(10) + 1)
      }
      at = start + bytesRead
      const end = data.lastIndexOf(10) + 1
      rest = Buffer.from(data.subarray(end))
      seen = true
      return { lines: parseLines(data.subarray(0, end).toString('utf8')), anew, cut }
    } finally {
      await handle.close()
    }
  }
}
