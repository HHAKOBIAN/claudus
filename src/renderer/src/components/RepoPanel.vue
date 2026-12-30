<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { explain, worst, type LineAct } from '../../../shared/repo'
import { now } from '../account'
import { go, openBranches, perform, run } from '../git'
import { checkRepo, newShell, state } from '../store'
import Branches from './Branches.vue'
import Icon, { type IconName } from './Icon.vue'
import Menu from './Menu.vue'

const lines = computed(() => explain(state.repo))
const tone = computed(() => (state.repoError ? 'warn' : worst(lines.value)))
const open = ref(localStorage.getItem('repo') !== 'closed')
function toggle(): void {
  open.value = !open.value
  localStorage.setItem('repo', open.value ? 'open' : 'closed')
}
const ICONS: Record<string, IconName> = { good: 'check', warn: 'warn', bad: 'warn' }
const checked = computed(() => {
  const { checkedAt, remote } = state.repo
  if (!remote) return ''
  if (!checkedAt) return 'Not checked yet'
  const m = Math.max(0, Math.floor((now.value - checkedAt) / 60000))
  return `Checked ${m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} days ago`}`
})

const ACTS: Record<LineAct, [string, string]> = {
  commit: ['Commit…', 'Choose files and write a message'],
  push: ['Push', 'Send your commits'],
  publish: ['Publish', 'Put this branch there, so others can see it'],
  pull: ['Pull', 'Get the new commits'],
  merge: ['Merge', 'Combine both, with one extra commit'],
  rebase: ['Rebase', 'Put your commits after the others. They get new ids.'],
  continue: ['Continue', 'Finish it with the files as they are now'],
  abort: ['Cancel it', 'Go back to how it was before'],
  create: ['New branch', 'Name a branch for what is here'],
  init: ['Create repository', 'Start tracking this folder with git. Nothing leaves this computer.'],
  unstash: ['Bring back', 'Put these changes back into the files'],
  ask: ['Ask Claude', 'Writes a message for Claude, which you send yourself']
}
const RUNS: Partial<Record<LineAct, string[]>> = { push: ['push'], publish: ['push'], pull: ['pull'], merge: ['pull'], rebase: ['pull'], continue: ['continue'], abort: ['abort'], init: ['init'], unstash: ['unstash'] }
const leaving = ref(false)
function act(a: LineAct): void {
  if (a === 'abort' && !leaving.value) return void (leaving.value = true)
  leaving.value = false
  void perform(a)
}

const branchMenu = ref<InstanceType<typeof Menu>>()
onMounted(() => (go.branches = () => branchMenu.value?.show()))
onBeforeUnmount(() => (go.branches = () => {}))
const changed = computed(() => !!(state.repo.staged || state.repo.modified || state.repo.untracked))
const calm = computed(() => !state.repo.unfinished && !state.repo.conflicts)
</script>

<template>
  <section class="repo" aria-label="Git status">
    <header>
      <button class="title" :aria-expanded="open" @click="toggle"><Icon name="chevron" class="chev" :class="{ down: open }" /><strong>Git</strong><span v-if="!open" class="ellipsis" :class="tone">{{ lines[0].text }}</span></button>
      <Menu v-if="state.repo.isRepo" ref="branchMenu" label="Branch" up>
        <template #button><span class="branch"><Icon name="branch" /><span class="ellipsis">{{ state.repo.branch || 'no branch' }}</span><Icon name="down" /></span></template>
        <template #default="{ close }"><Branches @close="close()" /></template>
      </Menu>
      <Menu v-if="state.repo.isRepo && calm" label="More git actions" up>
        <template #button><span class="icon-btn"><Icon name="more" /></span></template>
        <template #default="{ close }">
          <button class="entry" @click="close(), openBranches()"><Icon name="branch" /><strong>New branch…</strong><small>Uncommitted changes come along</small></button>
          <button class="entry" :disabled="!changed" @click="close(), run({ do: 'stash' }, 'Your changes are set aside.')"><Icon name="files" /><strong>Set changes aside</strong><small>Cleans the folder and keeps them until you bring them back</small></button>
          <button class="entry" :disabled="state.repo.empty" @click="close(), run({ do: 'undo' }, 'The commit is taken back. Its changes are still here.')"><Icon name="undo" /><strong>Take back the last commit</strong><small>Its changes stay, uncommitted. Not possible once it is pushed.</small></button>
        </template>
      </Menu>
    </header>
    <div v-if="open" class="body">
      <div v-if="state.repoError" class="row warn" role="alert"><Icon name="warn" /><div><span class="said">{{ state.repoError }}</span><div class="acts"><button v-if="state.repoLogin" class="btn" @click="newShell()">Open terminal</button><button class="btn" @click="state.repoError = ''">Dismiss</button></div></div></div>
      <ul aria-live="polite">
        <li v-for="l in lines" :key="l.text" class="row" :class="l.tone"><span v-if="l.tone === 'info'" class="spot" /><Icon v-else :name="ICONS[l.tone]" /><div>
          <span>{{ l.text }}<small v-if="l.hint">{{ l.hint }}</small></span>
          <div v-if="leaving && l.acts?.includes('abort')" class="acts"><small>What you solved so far is lost.</small><button class="btn" @click="leaving = false">Keep going</button><button class="btn danger" @click="act('abort')">Cancel the {{ state.repo.unfinished }}</button></div>
          <div v-else-if="l.acts?.length" class="acts"><button v-for="a in l.acts" :key="a" class="btn" :title="ACTS[a][1]" :disabled="!!state.doing || state.checking" @click="act(a)"><span v-if="state.doing && RUNS[a]?.includes(state.doing)" class="dot working" />{{ ACTS[a][0] }}</button></div>
        </div></li>
      </ul>
      <p v-if="checked" class="when">{{ checked }}<button class="link" :disabled="state.checking || !!state.doing" :title="`Ask ${state.repo.remote} for news. Nothing here is changed.`" @click="checkRepo">{{ state.checking ? 'Checking…' : 'Check' }}</button></p>
    </div>
  </section>
</template>

<style scoped>
/* In a low window it gives its room away, down to its title. */
.repo { flex: 0 1 auto; min-height: 37px; max-height: 45%; overflow-y: auto; border-top: 1px solid var(--line); }
header { display: flex; align-items: center; gap: 2px; padding: 4px 4px 4px 8px; }
.title { display: flex; align-items: center; gap: 6px; flex: 1 0 auto; max-width: 60%; min-width: 0; height: 28px; }
.branch { display: flex; align-items: center; gap: 4px; min-width: 0; max-width: 100%; height: 26px; padding: 0 6px; border-radius: 7px; font-size: 12px; color: var(--dim); }
.branch:hover { background: var(--hover); color: var(--text); }
.branch svg { width: 12px; flex: none; }
.title strong { font-weight: 600; color: var(--strong); }
.title span { font-size: 12px; }
.chev { width: 12px; color: var(--dim); flex: none; }
.down { transform: rotate(90deg); }
.body { padding: 0 12px 10px 10px; }
.row { display: grid; grid-template-columns: 16px 1fr; gap: 7px; padding: 3px 0; }
.row svg { margin-top: 1px; }
.row > div { min-width: 0; }
.row span { min-width: 0; overflow-wrap: anywhere; user-select: text; }
.said { white-space: pre-wrap; }
.acts { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; padding: 4px 0 3px; }
.acts small { width: 100%; }
.acts .btn { height: 24px; padding: 0 9px; font-size: 12px; }
.danger { background: var(--red); color: var(--panel); }
.link { margin-left: 8px; color: var(--accent); }
.link:disabled { color: var(--dim); }
.row small { display: block; font-size: 12px; color: var(--dim); }
.good svg { color: var(--green); } .spot { width: 5px; height: 5px; margin-top: 7px; border-radius: 50%; background: var(--dim); justify-self: center; }
.warn svg, .title .warn { color: var(--needs); } .bad svg, .title .bad { color: var(--red); } .title .good, .title .info { color: var(--dim); }
.when { padding: 3px 0 0 23px; font-size: 12px; color: var(--dim); }
</style>
