import { readFile, readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { PROGRAMS, stacksIn, type Look, type Stack } from '../shared/stacks'
import { findProgram, forgetEnv } from './env'
import { isInside, resolveIn } from './roots'

/** Files that say what a project is made with, or how it starts. */
const TEXT = /^(package\.json|pyproject\.toml|requirements\.txt|Pipfile|Cargo\.toml|pom\.xml|(build|settings)\.gradle(\.kts)?|composer\.json|Gemfile|pubspec\.yaml|Package\.swift|CMakeLists\.txt|(GNU)?[Mm]akefile|.+\.(cs|fs)proj|(main|app|api|wsgi|__init__)\.py)$/
/** Looked into as part of the folder they are in. */
const INSIDE = ['app', 'bin', 'cmd', 'public', 'spec', 'src', 'src/bin', 'test', 'tests', 'Tests']
/** Projects with several parts keep them in here. */
const GROUPS = ['apps', 'packages', 'services', 'src']
const SKIP = /^(\..*|node_modules|vendor|dist|build|out|target|bin|obj|coverage|venv|Pods|third_party|Library)$/
const MAX = 256 * 1024

async function look(root: string, dir: string): Promise<{ look: Look; folders: string[] }> {
  const names: string[] = []
  const folders: string[] = []
  const text: Record<string, string> = {}
  const add = async (sub: string): Promise<void> => {
    // Links are left out, because they can lead out of the project.
    const entries = await readdir(join(root, dir, sub), { withFileTypes: true }).catch(() => [])
    await Promise.all(entries.map(async (e) => {
      const name = sub ? `${sub}/${e.name}` : e.name
      names.push(name)
      if (!sub && e.isDirectory()) folders.push(e.name)
      if (!e.isFile() || !TEXT.test(e.name)) return
      const file = join(root, dir, name)
      if ((await stat(file)).size <= MAX) text[name] = await readFile(file, 'utf8')
    }))
  }
  await add('')
  await Promise.all(INSIDE.filter((s) => folders.includes(s.split('/')[0])).map(add))
  return { look: { dir, names: names.sort(), text }, folders: folders.filter((f) => !SKIP.test(f)).sort() }
}

async function detect(root: string): Promise<Stack[]> {
  const base = await resolveIn(root, '')
  const top = await look(base, '')
  // Your home folder holds everything else too, and macOS asks before a program may look into some of it.
  const wide = isInside(base, homedir())
  const direct = wide ? [] : top.folders
  const grouped = await Promise.all(direct.filter((f) => GROUPS.includes(f)).map(async (f) => (await look(base, f)).folders.map((x) => `${f}/${x}`)))
  const below = await Promise.all([...direct, ...grouped.flat()].slice(0, 80).map((d) => look(base, d).then((l) => l.look)))
  return stacksIn([top.look, ...below], process.platform)
}

/** What a project can do. fresh: look again for programs that were missing, as they may be installed by now. */
export async function stacks(root: string, fresh: boolean): Promise<Stack[]> {
  const found = await detect(root)
  const missing = async (): Promise<void> => {
    for (const s of found) {
      const gone = (await Promise.all(s.needs.map(async (n) => ((await findProgram(n)) ? '' : n)))).find(Boolean)
      s.missing = gone ? PROGRAMS[gone] : undefined
    }
  }
  await missing()
  if (fresh && found.some((s) => s.missing)) {
    forgetEnv()
    await missing()
  }
  return found
}

/** The window only says which task. What that runs is read from the project again. */
export async function commandOf(root: string, id: string): Promise<{ command: string; cwd: string }> {
  for (const s of await detect(root)) {
    const task = s.tasks.find((t) => t.id === id)
    if (task) return { command: task.command, cwd: await resolveIn(root, s.dir) }
  }
  throw new Error('This project has changed, and that command is no longer in it')
}
