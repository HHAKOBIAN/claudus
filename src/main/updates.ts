import { app } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import updater from 'electron-updater'
import { explainUpdate, type Update } from '../shared/updates'
import * as settings from './settings'

const { autoUpdater } = updater
const EVERY = 6 * 3600000
let tell: (u: Update) => void = () => {}
let asked = 0
let now: Update = { phase: 'none', current: app.getVersion(), version: '', percent: 0, at: 0, error: '', able: false }

const linuxPackage = (): boolean => !!process.env.APPIMAGE || existsSync(join(process.resourcesPath, 'package-type'))
const able = (): boolean => autoUpdater.forceDevUpdateConfig || (app.isPackaged && (process.platform !== 'linux' || linuxPackage()))
const set = (change: Partial<Update>): void => tell((now = { ...now, ...change }))
const failed = (e: Error): void => set({ phase: now.version ? 'found' : 'none', percent: 0, error: explainUpdate(e.message) })

export const get = (): Update => ({ ...now, able: able() })

/** Asks GitHub which version is the newest. Downloads nothing. */
export async function check(): Promise<Update> {
  const phase = (): Update['phase'] => now.phase
  if (able() && (phase() === 'none' || phase() === 'found')) {
    asked = Date.now()
    set({ phase: 'checking', error: '' })
    // Errors arrive as an event as well.
    await autoUpdater.checkForUpdates().catch(() => {})
    if (phase() === 'checking') set({ phase: now.version ? 'found' : 'none' })
  }
  return get()
}

export async function download(): Promise<void> {
  if (now.phase !== 'found') return
  set({ phase: 'loading', percent: 0, error: '' })
  await autoUpdater.downloadUpdate().catch(() => {})
}

/** Closes Claudus, puts the new version in its place and opens that. */
export function install(): void {
  if (now.phase !== 'ready') return
  set({ phase: 'restarting', error: '' })
  // The window shows this first. Installing a Linux package holds everything up while it asks for the password.
  setTimeout(() => autoUpdater.quitAndInstall(true, true), 200)
}

export function start(listener: (u: Update) => void): void {
  tell = (u) => listener({ ...u, able: able() })
  autoUpdater.logger = null
  autoUpdater.autoDownload = false
  // Someone who downloaded it and quits gets it at the next start. A Linux package would ask for the password then.
  autoUpdater.autoInstallOnAppQuit = process.platform !== 'linux'
  // Otherwise GitHub gets a number with each question that stays the same for this computer.
  autoUpdater.requestHeaders = { 'x-user-staging-id': '' }
  autoUpdater.on('update-available', (i) => set({ phase: 'found', version: i.version, at: Date.now() }))
  autoUpdater.on('update-not-available', () => set({ phase: 'none', version: '', at: Date.now() }))
  autoUpdater.on('download-progress', (p) => { if (now.phase === 'loading') set({ percent: Math.floor(p.percent) }) })
  autoUpdater.on('update-downloaded', (i) => set({ phase: 'ready', version: i.version, percent: 100 }))
  autoUpdater.on('error', failed)
  const due = (): void => { if (settings.get().updates && Date.now() - asked > EVERY) void check() }
  setTimeout(due, 5000)
  // Shorter than the pause between checks, because a computer that sleeps stops the clock.
  setInterval(due, 20 * 60000)
}
