<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { displayName } from '../../../shared/sessions'
import type { Change } from '../../../shared/types'
import { account } from '../account'
import { current } from '../accounts'
import { active, docs, openFile } from '../docs'
import { go, nextCommit, push, run } from '../git'
import { pathMenu } from '../paths'
import { began, groupIn, message as words, root, seeCommitted, state } from '../store'
import ChangesCheck from './ChangesCheck.vue'
import Icon from './Icon.vue'

const split = (p: string): [string, string] => {
  const i = p.lastIndexOf('/')
  return [p.slice(i + 1), i < 0 ? '' : p.slice(0, i)]
}
const WORD = { M: 'Edited', A: 'New', D: 'Deleted', '?': 'New' }

const next = computed(nextCommit)
/** Comparing with the main branch also lists what is committed already, so nothing can be chosen there. */
const canCommit = computed(() => state.git.isRepo && state.diffMode === 'uncommitted' && !state.repo.unfinished && !state.repo.conflicts && !!state.git.changes.length)
const chosen = computed(() => state.git.changes.map((c) => c.path).filter((p) => !next.value.without.includes(p)))
const all = computed(() => chosen.value.length === state.git.changes.length)
function toggle(path: string): void {
  const w = next.value.without
  next.value.without = w.includes(path) ? w.filter((p) => p !== path) : [...w, path]
}
const toggleAll = (): void => void (next.value.without = all.value ? state.git.changes.map((c) => c.path) : [])

/** What is not in the list because it is committed. */
const past = computed(() => {
  const c = state.git.committed
  return c && state.diffMode === 'uncommitted' ? `${c.files === 1 ? '1 file' : `${c.files} files`} committed${c.commits > 1 ? ` in ${c.commits} commits` : ''}` : ''
})

const unsaved = computed(() => docs.filter((d) => d.dirty && d.root === root.value && chosen.value.includes(d.path)).length)
const busyHere = computed(() => state.sessions.find((s) => s.cwd === root.value && groupIn(s) === 'working'))

const box = ref<HTMLTextAreaElement>()
onMounted(() => (go.message = () => box.value?.focus()))
onBeforeUnmount(() => (go.message = () => {}))

async function commit(andPush: boolean): Promise<void> {
  const text = next.value.message
  if (!text.trim() || !chosen.value.length) return
  const target = next.value
  if (!(await run({ do: 'commit', message: text, paths: chosen.value }, 'Committed.'))) return
  if (target.message === text) target.message = ''
  target.without = []
  if (andPush) await push()
}

const writing = ref(false)
const failed = ref('')
async function write(): Promise<void> {
  const at = root.value
  if (!at || writing.value) return
  const target = next.value
  writing.value = true
  failed.value = ''
  try {
    const text = await window.api.commitMessage(at, chosen.value, current.value)
    if (!target.message.trim()) target.message = text
  } catch (e) {
    failed.value = words(e)
  } finally {
    writing.value = false
  }
}

/** Problems by file, from the tools of the project. */
const found = ref<Record<string, { n: number; error: boolean }>>({})

const sure = ref('')
async function discard(c: Change): Promise<void> {
  sure.value = ''
  await run({ do: 'discard', path: c.path }, c.status === 'D' ? `${split(c.path)[0]} is back.` : `Changes to ${split(c.path)[0]} are gone. That version is in the trash.`)
}
</script>

<template>
  <div class="changes">
    <div class="scroll">
      <p v-if="!state.git.isRepo" class="note">This folder is not a git repository, so there is nothing to compare.</p>
      <p v-else-if="!state.git.changes.length" class="note">No changes since {{ state.git.base === 'last commit' ? 'the last commit' : state.git.base || 'the start' }}.</p>
      <button v-if="past" class="past" :title="`Compare with ${began ? 'how the files were when this chat began' : 'the main branch'}`" @click="seeCommitted"><Icon name="check" /><span><strong>{{ past }}</strong><span class="dim">{{ began ? 'Since this chat began' : 'Not in the main branch' }}</span></span><span class="see">Show</span></button>
      <label v-if="canCommit && state.git.changes.length > 1" class="all dim"><input type="checkbox" :checked="all" :indeterminate="!all && !!chosen.length" @change="toggleAll" />{{ chosen.length }} of {{ state.git.changes.length }} chosen</label>
      <div v-for="ch in state.git.changes" :key="ch.path" class="change" :class="{ on: active?.path === ch.path, can: canCommit, out: canCommit && next.without.includes(ch.path) }">
        <input v-if="canCommit" type="checkbox" :checked="!next.without.includes(ch.path)" :aria-label="`Commit ${ch.path}`" @change="toggle(ch.path)" />
        <button class="open" :title="ch.path" @click="openFile(ch.path, true)" @contextmenu="pathMenu($event, `./${ch.path}`)">
          <span class="ellipsis"><span class="n">{{ split(ch.path)[0] }}</span> <span class="dim">{{ split(ch.path)[1] }}</span></span>
          <span class="counts"><i v-if="found[ch.path]" class="found" :class="{ r: found[ch.path].error }" :title="found[ch.path].n === 1 ? '1 problem' : `${found[ch.path].n} problems`"><Icon name="warn" />{{ found[ch.path].n }}</i><i v-if="ch.status !== 'M'" :class="ch.status === 'D' ? 'r' : 'a'">{{ WORD[ch.status] }}</i><template v-else><i v-if="ch.added" class="a">+{{ ch.added }}</i><i v-if="ch.removed" class="r">−{{ ch.removed }}</i><i v-if="!ch.added && !ch.removed" class="dim">Edited</i></template></span>
        </button>
        <button v-if="canCommit" class="icon-btn undo" :title="ch.status === 'D' ? 'Bring this file back' : 'Undo the changes to this file. The version you undo goes to the trash.'" :aria-label="`Undo the changes to ${ch.path}`" @click="sure = ch.path"><Icon name="undo" /></button>
        <div v-if="sure === ch.path" class="sure"><span>{{ ch.status === 'D' ? 'Bring it back?' : ch.status === 'M' ? 'Undo these changes?' : 'Delete this new file?' }}</span><button class="btn" @click="sure = ''">Keep</button><button class="btn primary" @click="discard(ch)">{{ ch.status === 'D' ? 'Bring back' : ch.status === 'M' ? 'Undo' : 'Delete' }}</button></div>
      </div>
    </div>

    <ChangesCheck v-if="state.git.isRepo" @counts="found = $event" />
    <form v-if="canCommit" class="commit" @submit.prevent="commit(false)" @keydown.enter.meta.prevent="commit(false)" @keydown.enter.ctrl.prevent="commit(false)">
      <div class="box">
        <textarea ref="box" v-model="next.message" rows="2" aria-label="Commit message" placeholder="What changed?" />
        <button v-if="account?.signedIn && !next.message" type="button" class="icon-btn write" :disabled="writing || !chosen.length" title="Let Claude write it. Uses a little of your plan (Haiku)." aria-label="Let Claude write the message" @click="write"><span v-if="writing" class="dot working" /><Icon v-else name="spark" /></button>
      </div>
      <p v-if="failed" class="hint bad" role="alert">{{ failed }}</p>
      <p v-if="unsaved" class="hint">{{ unsaved === 1 ? 'A chosen file has' : `${unsaved} chosen files have` }} unsaved changes. Only what is saved gets committed.</p>
      <p v-else-if="busyHere" class="hint">{{ displayName(busyHere) }} is still working in this folder.</p>
      <div class="go">
        <button class="btn primary" :disabled="!next.message.trim() || !chosen.length || !!state.doing">{{ state.doing === 'commit' ? 'Committing…' : `Commit ${chosen.length} ${chosen.length === 1 ? 'file' : 'files'}` }}</button>
        <button v-if="state.repo.remote && !state.repo.detached" type="button" class="btn" :disabled="!next.message.trim() || !chosen.length || !!state.doing" @click="commit(true)">and push</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
/* Never lower than the box for the message with its buttons. Only the list above it gets smaller. */
.changes { display: flex; flex-direction: column; flex: 1; min-height: min-content; }
.scroll { flex: 1 1 0px; min-height: 60px; overflow-y: auto; padding: 2px 6px 10px; }
.note { padding: 8px 8px; color: var(--dim); }
.past { display: flex; align-items: center; gap: 9px; width: 100%; margin: 2px 0 6px; padding: 7px 10px; border: 1px solid var(--line); border-radius: 8px; text-align: left; }
.past:hover { background: var(--hover); }
.past svg { color: var(--green); }
.past > span { display: grid; min-width: 0; }
.past strong { font-weight: 500; color: var(--strong); }
.past .dim { font-size: 12px; }
.past .see { margin-left: auto; color: var(--accent); font-size: 12px; }
input[type='checkbox'] { flex: none; width: 14px; height: 14px; margin: 0; accent-color: var(--accent); }
.all { display: flex; align-items: center; gap: 8px; height: 24px; padding: 0 8px; font-size: 12px; }
.change { position: relative; display: flex; align-items: center; gap: 8px; min-height: 27px; padding: 0 8px; border-radius: 6px; flex-wrap: wrap; }
.change:hover { background: var(--hover); }
.change.on { background: var(--selected); }
.out .open { opacity: .55; }
.open { display: flex; flex: 1; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; height: 27px; }
.n { color: var(--strong); }
.counts { display: flex; gap: 6px; font-size: 12px; font-variant-numeric: tabular-nums; flex: none; }
i { font-style: normal; }
.found { display: flex; align-items: center; gap: 2px; color: var(--needs); }
.found svg { width: 13px; height: 13px; }
.a { color: var(--green); } .r { color: var(--red); }
.undo { position: absolute; right: 2px; top: 0; height: 27px; opacity: 0; background: var(--hover); }
.change:hover .undo, .undo:focus-visible { opacity: 1; }
.can:hover .counts, .can:has(.undo:focus-visible) .counts { visibility: hidden; }
.sure { display: flex; align-items: center; gap: 6px; width: 100%; padding: 2px 0 6px; }
.sure span { flex: 1; font-size: 12px; }
.sure .btn { height: 24px; padding: 0 9px; font-size: 12px; }
.commit { flex: none; display: grid; gap: 6px; padding: 8px; border-top: 1px solid var(--line); }
.box { position: relative; }
textarea { display: block; min-height: 50px; max-height: 180px; field-sizing: content; padding-right: 32px; line-height: 1.4; }
.write { position: absolute; right: 2px; top: 2px; }
.write svg { color: var(--accent); }
.hint { font-size: 12px; color: var(--dim); }
.bad { color: var(--red); overflow-wrap: anywhere; }
.go { display: flex; gap: 6px; }
.go .primary { flex: 1; }
</style>
