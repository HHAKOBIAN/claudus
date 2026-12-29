import { existsSync } from 'node:fs'
import { cleanSettings, type Settings } from '../shared/settings'
import { inUserData, readJson, writeJson } from './store'

let cached: Settings | undefined
const file = (): string => inUserData('settings.json')

function load(): Settings {
  const saved = readJson(file()) as Partial<Settings> | undefined
  const all = cleanSettings(saved)
  // The guide is for a new install. Whoever used a version without it has set things up already.
  if (typeof saved?.guided !== 'boolean') all.guided = !!saved || existsSync(inUserData('folders.json'))
  return all
}
export const get = (): Settings => (cached ??= load())

export function set(change: Partial<Settings>): Settings {
  cached = cleanSettings({ ...get(), ...change })
  writeJson(file(), cached)
  return cached
}
