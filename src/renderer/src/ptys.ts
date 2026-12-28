import type { PtyExit } from '../../shared/types'

interface Listener { data: (d: string) => void; exit: (e: PtyExit) => void }
const listeners = new Map<string, Listener>()

window.api.onPtyData((id, data) => listeners.get(id)?.data(data))
window.api.onPtyExit((e) => listeners.get(e.id)?.exit(e))

export const listen = (id: string, l: Listener): void => void listeners.set(id, l)
export const unlisten = (id: string): void => void listeners.delete(id)
