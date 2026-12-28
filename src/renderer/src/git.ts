import { nextTick, reactive } from 'vue'
import { published, type GitAct, type LineAct } from '../../shared/repo'
import { blank, chatting, insert, newChat } from './chat'
import { checkRepo, message, refreshGit, root, state, toast } from './store'

/** What the person prepared for the next commit, by folder. */
const prepared = reactive({} as Record<string, { message: string; without: string[] }>)
export const nextCommit = (): { message: string; without: string[] } => (prepared[root.value ?? ''] ??= { message: '', without: [] })

/** Filled in by the panels, so menus and commands can get there. */
export const go = { message: (): void => {}, branches: (): void => {} }

/** Runs one git action in the folder on screen, and shows what git said if it did not work. */
export async function run(what: GitAct, done = ''): Promise<boolean> {
  const at = root.value
  if (!at || state.doing) return false
  state.doing = what.do
  state.repoError = ''
  try {
    const { status, error, login, message: undone } = await window.api.gitAct(at, what)
    if (undone) (prepared[at] ??= { message: '', without: [] }).message ||= undone
    if (root.value === at) {
      state.repo = status
      state.repoError = error ?? ''
      state.repoLogin = !!login
      if (what.do === 'init' && !error) state.worktrees = await window.api.worktrees(at).catch(() => [])
    }
    if (error) {
      showRepo()
      return false
    }
    if (done) toast(done)
    return !status.conflicts
  } catch (e) {
    if (root.value === at) {
      state.repoError = message(e)
      state.repoLogin = false
      showRepo()
    }
    return false
  } finally {
    state.doing = ''
    void refreshGit()
  }
}

function showRepo(): void {
  state.showFiles = true
  if (state.sideTab.startsWith('ext:')) state.sideTab = 'changes'
}
export function openCommit(): void {
  state.showFiles = true
  state.sideTab = 'changes'
  state.diffMode = 'uncommitted'
  void nextTick(() => go.message())
}
export function openBranches(): void {
  showRepo()
  void nextTick(() => go.branches())
}

function askAboutConflicts(): void {
  const text = 'Solve the merge conflicts in this folder. Work here and not in a worktree, because the unfinished merge is here. Keep what both sides wanted, run the tests, and tell me what you chose. Do not commit.'
  if (chatting.value || blank.value) insert(text)
  else newChat({ prompt: text })
}

export const push = (): Promise<boolean> => {
  const { remote, branch } = state.repo
  return run({ do: 'push' }, published(state.repo) ? `Pushed to ${remote}.` : `${branch} is now on ${remote}.`)
}
/** What the button next to a line in the git panel does. */
export function perform(act: LineAct): unknown {
  switch (act) {
    case 'commit': return openCommit()
    case 'push': case 'publish': return push()
    case 'pull': return run({ do: 'pull', how: 'forward' }, `You have the newest version from ${state.repo.remote}.`)
    case 'merge': case 'rebase': return run({ do: 'pull', how: act })
    case 'unstash': return run({ do: 'unstash' }, 'The changes are back.')
    case 'continue': case 'abort': case 'init': return run({ do: act })
    case 'create': return openBranches()
    case 'ask': return askAboutConflicts()
  }
}
export { checkRepo }
