import { nextTick, reactive } from 'vue'
import { published, type GitAct, type LineAct } from '../../shared/repo'
import { blank, chatting, insert, newChat } from './chat'
import { keepAll, strings } from './keep'
import { checkRepo, message, refreshGit, root, state, toast } from './store'

/** What the person prepared for the next commit, by folder. */
const prepared = reactive({} as Record<string, { message: string; without: string[] }>)
keepAll('commit:', prepared, ({ message, without }) => (message.trim() ? { message, without } : undefined), (kept, now) => Object.assign(now ?? {}, { message: typeof kept.message === 'string' ? kept.message : '', without: strings(kept.without) }))
export const nextCommit = (): { message: string; without: string[] } => (prepared[root.value ?? ''] ??= { message: '', without: [] })

/** Filled in by the panels, so menus and commands can get there. */
export const go = { message: (): void => {}, branches: (): void => {} }

interface Job { at: string; key: string; end: Promise<boolean> }
/** What git does now and what comes after it, in the order of the clicks. */
const jobs: Job[] = []

/** Runs a git action in the folder on screen, after those that were clicked before it. */
export async function run(what: GitAct, done = ''): Promise<boolean> {
  const at = root.value
  const key = JSON.stringify(what)
  // A double click means the action once.
  if (!at || jobs.some((j) => j.at === at && j.key === key)) return false
  const start = (): Promise<boolean> => act(at, what, done)
  const before = jobs.at(-1)
  const job: Job = { at, key, end: before ? after(before, at, start) : start() }
  jobs.push(job)
  try {
    return await job.end
  } finally {
    jobs.splice(jobs.indexOf(job), 1)
  }
}
async function after(before: Job, at: string, start: () => Promise<boolean>): Promise<boolean> {
  const slow = setTimeout(() => toast('Git is still busy. This comes right after.'), 700)
  const worked = await before.end
  clearTimeout(slow)
  if (worked || before.at !== at) return start()
  // What git said stays on screen. The click was meant for a folder where the step before had worked.
  toast('The git step before this one did not work, so this one was not done.')
  return false
}

/** Does it, and shows what git said if it did not work. */
async function act(at: string, what: GitAct, done: string): Promise<boolean> {
  const had = root.value === at ? state.repo.conflicts : 0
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
    return status.conflicts <= had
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
