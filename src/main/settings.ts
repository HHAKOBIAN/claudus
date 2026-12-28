import { cleanSettings, type Settings } from '../shared/settings'
import { inUserData, readJson, writeJson } from './store'

let cached: Settings | undefined
const file = (): string => inUserData('settings.json')

export const get = (): Settings => (cached ??= cleanSettings(readJson(file())))

export function set(change: Partial<Settings>): Settings {
  cached = cleanSettings({ ...get(), ...change })
  writeJson(file(), cached)
  return cached
}
