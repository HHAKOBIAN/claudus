import { realpath } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

/**
 * The interface can only reach files inside folders that belong to a session
 * or that the user picked. Everything goes through `resolveIn`.
 */
const allowed = new Set<string>()

export const allowRoot = (root: string): void => void allowed.add(resolve(root))

export function checkRoot(root: string): string {
  const full = resolve(root)
  if (!allowed.has(full)) throw new Error('That folder is not open in Flottille')
  return full
}

export function isInside(root: string, target: string): boolean {
  const rel = relative(root, target)
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel))
}

/** Returns the real path, and refuses `..` and symlinks that lead out of the root. */
export async function resolveIn(root: string, path: string): Promise<string> {
  const base = await realpath(checkRoot(root))
  const wanted = resolve(base, path)
  if (!isInside(base, wanted)) throw new Error('That path is outside the folder')
  let real: string
  try {
    real = await realpath(wanted)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    real = join(await realpath(dirname(wanted)), basename(wanted))
  }
  if (!isInside(base, real)) throw new Error('That path links to somewhere outside the folder')
  return real
}
