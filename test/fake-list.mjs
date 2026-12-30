// The files of the stand-in. Its processes and the tests change them at the same time.
import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

export function write(file, value) {
  // The app reads these files at any moment, so they are replaced in one step.
  const tmp = `${file}.${process.pid}`
  writeFileSync(tmp, JSON.stringify(value))
  // Windows refuses this for a moment while someone reads the old file.
  for (let left = 50; ; left--) {
    try { return renameSync(tmp, file) } catch (e) {
      if (!left || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e
      sleep(20)
    }
  }
}

/** Changes the list of agents. One at a time: of two that read it at once, the later one would undo what the other wrote. */
export function changeList(dir, change) {
  const file = join(dir, 'sessions.json')
  const lock = `${file}.lock`
  for (let left = 1000; ; left--) {
    try { mkdirSync(lock); break } catch (e) {
      if (!left) throw e
      // Whoever had it was ended in the middle.
      try { if (Date.now() - statSync(lock).mtimeMs > 2000) rmdirSync(lock) } catch { /* it is free by now */ }
      sleep(5)
    }
  }
  try { write(file, change(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [])) } finally { rmdirSync(lock) }
}
