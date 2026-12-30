<script setup lang="ts">
import { computed } from 'vue'
import { TUNE_UP, type Command } from '../../../shared/commands'
import { canAttach } from '../../../shared/sessions'
import { current } from '../accounts'
import { chatting } from '../chat'
import { toConversation } from '../mention'
import { activePane, dispatch, root, runDoctor, selected, state } from '../store'
import Modal from './Modal.vue'

const canRunHere = computed(() =>
  chatting.value
    ? !!selected.value && canAttach(selected.value)
    : !!activePane.value && activePane.value.exit === undefined && (activePane.value.req.kind === 'attach' || (activePane.value.req.kind === 'claude' && activePane.value.req.what === 'session'))
)
const TITLES: Record<string, string> = {
  '/doctor prompt-audit': 'Prompt audit',
  '/doctor': 'Setup check',
  '/context all': 'Context',
  '/usage': 'Usage',
  '/skill-doctor': 'Skills',
  '/fewer-permission-prompts': 'Fewer permission prompts',
  '/insights': 'Insights'
}
const here = (c: Command): void => void toConversation(c.name, true)
function apart(c: Command): void {
  if (!root.value) return
  dispatch(root.value, { prompt: c.name, name: TITLES[c.name], model: '', effort: '', permissionMode: '' }, current.value)
}
/** These act on the machine or project, not on the open conversation, so they can run on their own. */
const standalone = (c: Command): boolean => c.name.startsWith('/doctor') || c.name === '/fewer-permission-prompts'
</script>

<template>
  <Modal title="Tune up Claude Code" :width="660" @close="state.overlay === 'tune' && (state.overlay = null)">
    <template #default="{ close }">
      <p class="dim intro">Checks that make Claude Code cheaper and better. In a new chat, a check does not fill up the conversation you are in.</p>
      <ul>
        <li v-for="c in TUNE_UP" :key="c.name">
          <div><strong>{{ TITLES[c.name] }}</strong> <span class="mono dim cmd">{{ c.name }}</span><span v-if="c.tokens" class="tag" title="Claude does work for this, so it counts toward your usage">uses your plan</span><p class="dim">{{ c.about }}</p></div>
          <button v-if="standalone(c)" class="btn" :disabled="!root" @click="close(), apart(c)">New chat</button>
          <button class="btn" :disabled="!canRunHere" :title="canRunHere ? 'Runs in the conversation on screen' : 'Open an agent first'" @click="close(), here(c)">Run here</button>
        </li>
        <li><div><strong>Installation check</strong> <span class="mono dim cmd">claude doctor</span><p class="dim">Works without an agent</p></div><button class="btn" :disabled="!root" @click="close(), runDoctor(root!, current)">Run</button></li>
      </ul>
      <p v-if="!canRunHere" class="dim foot">To use “Run here”, open an agent first.</p>
    </template>
  </Modal>
</template>

<style scoped>
.intro { margin-bottom: 8px; }
li { display: flex; align-items: center; gap: 8px; padding: 9px 0; border-top: 1px solid var(--line); }
li > div { flex: 1; min-width: 0; }
strong { color: var(--strong); font-weight: 600; }
.cmd { font-size: 12px; margin-left: 6px; }
.tag { display: inline-block; margin-left: 8px; white-space: nowrap; font-size: 11px; color: var(--dim); background: var(--soft); border-radius: 4px; padding: 2px 5px; }
.foot { padding-top: 10px; border-top: 1px solid var(--line); }
</style>
