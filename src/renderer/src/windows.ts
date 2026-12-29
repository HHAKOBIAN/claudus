import { projectOf } from '../../shared/sessions'
import { settings } from './settings'
import { fail, openFolder, project, state, within } from './store'

/** Opens a window for the project of this folder, or shows the one that has it. Without a folder, an empty one. */
export const openWindow = (folder = '', agent = '', only = settings.only): void => void window.api.openWindow(folder, only, agent).catch(fail)

/** There are agents of other projects, so the list can have them or not. */
export const mixed = (path: string): boolean => state.sessions.some((s) => !within(projectOf(s.cwd), path))

/** Lets the person pick a project, and asks how to open it when there is a choice. */
export async function openProject(): Promise<void> {
  const path = await window.api.pickFolder().catch((e) => (fail(e), null))
  if (!path) return
  if (path === project.value) return openFolder(path)
  if (settings.openIn === 'ask' && (project.value || mixed(path))) return void (state.opening = path)
  if (settings.openIn === 'new' && project.value) openWindow(path)
  else openFolder(path)
}
