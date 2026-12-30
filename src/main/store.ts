import { app } from 'electron'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const inUserData = (...parts: string[]): string => join(app.getPath('userData'), ...parts)

export function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

/** Writes next to the file and renames, so a crash can't leave half a file. */
export function writeJson(file: string, value: unknown): void {
  const text = JSON.stringify(value, null, 2)
  const next = `${file}.new`
  mkdirSync(dirname(file), { recursive: true })
  try {
    writeFileSync(next, text)
    renameSync(next, file)
  } catch {
    // On Windows, another program can hold or take the new file for a moment, such as a virus scanner.
    writeFileSync(file, text)
    rmSync(next, { force: true })
  }
}
