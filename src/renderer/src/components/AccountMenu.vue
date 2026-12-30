<script setup lang="ts">
import { computed, ref } from 'vue'
import { endsText, resetText } from '../../../shared/usage'
import { account, external, limits, now, planName, refreshUsage, signIn, signOut, usage, usageAt, version } from '../account'
import { keyText, tip } from '../keys'
import { act } from '../actions'
import { state } from '../store'
import Icon from './Icon.vue'
import Menu from './Menu.vue'
import Meter from './Meter.vue'

const main = computed(() => limits.value.filter((l) => l.key === 'session' || l.key === 'week' || l.key === 'spend'))
const short = (key: string): string => (key === 'session' ? '5 h' : key === 'week' ? 'Week' : 'Spend')
const leaving = ref(false)
const ends = computed(() => account.value?.ends && endsText(account.value.ends, now.value))
const minutes = computed(() => Math.floor((now.value - usageAt.value) / 60000))
const age = computed(() => (!usageAt.value ? '' : minutes.value < 1 ? 'just now' : minutes.value < 60 ? `${minutes.value} min ago` : `${Math.floor(minutes.value / 60)} h ago`))
const busy = computed(() => state.sessions.filter((s) => s.status === 'busy').length)
async function leave(close: () => void): Promise<void> {
  leaving.value = false
  close()
  await signOut()
}
</script>

<template>
  <button v-if="account && !account.signedIn" class="btn primary" @click="signIn()"><Icon name="user" />Sign in</button>
  <Menu v-else-if="account" label="Account and usage" :hint="tip('Account and usage', 'usage')" opens="account">
    <template #button="{ open }">
      <span class="chip" :class="{ on: open }">
        <Meter v-for="l in main" :key="l.key" :label="short(l.key)" :used="l.used" />
        <span class="who"><Icon name="user" />{{ planName }}</span>
      </span>
    </template>
    <template #default="{ close }">
      <template v-if="!leaving">
        <p class="id" @vue:mounted="refreshUsage(20000)"><strong class="ellipsis">{{ account.email || planName }}</strong><span class="dim ellipsis">{{ [planName, account.org].filter(Boolean).join(' · ') }}</span></p>
        <template v-if="limits.length">
          <hr />
          <div v-for="l in limits" :key="l.key" class="limit"><Meter wide :label="l.label" :used="l.used" /><small class="dim">{{ resetText(l, now) }}</small></div>
        </template>
        <p v-else-if="account.method === 'claude.ai'" class="dim">{{ usage.loading ? 'Reading your plan limits…' : 'No plan limits to show.' }}</p>
        <p v-else class="dim">You pay for what you use, so there are no plan limits.</p>
        <button v-if="account.method === 'claude.ai'" class="entry" :disabled="usage.loading" @click="refreshUsage()"><Icon name="refresh" /><strong>{{ usage.loading ? 'Updating…' : 'Update usage' }}</strong><small v-if="age">{{ usage.failed ? `Claude Code gave no figures. These are from ${age}` : `Updated ${age}` }}</small></button>
        <button class="entry" @click="close(), act('spend')"><Icon name="bars" /><strong>See which chats used it</strong><kbd v-if="keyText('spend')">{{ keyText('spend') }}</kbd><small>By chat, subagent and model</small></button>
        <hr />
        <template v-if="!external">
          <button class="entry" @click="close(), signIn()"><Icon name="user" /><strong>Switch account</strong><small>Sign in with another Claude account</small></button>
          <button class="entry" @click="close(), signIn(true)"><span class="none" /><strong>Use an API account</strong><small>Sign in with Anthropic Console and pay for what you use</small></button>
          <button v-if="ends" class="entry" :class="{ soon: ends.soon }" title="Sign in again" @click="close(), signIn()"><Icon :name="ends.soon ? 'warn' : 'refresh'" /><strong>Sign-in ends {{ ends.when }}</strong><small>{{ ends.left }} Sign in again before then, so your agents keep working</small></button>
          <button class="entry" @click="leaving = true"><Icon name="close" /><strong>Sign out</strong></button>
        </template>
        <p v-else class="dim">Claude is provided by {{ account.provider || 'your organization' }}, so the login is managed there.</p>
        <p v-if="version" class="dim ver">Claude Code {{ version }}</p>
      </template>
      <div v-else class="leave">
        <p><strong>Sign out of Claude Code?</strong></p>
        <p class="dim">This signs you out everywhere on this computer, also in your terminal and your editor. Saved logins of MCP servers are removed too.<template v-if="busy">{{ busy === 1 ? ' One agent is' : ` ${busy} agents are` }} working and will stop getting answers.</template></p>
        <div class="row"><button class="btn" @click="leaving = false">Cancel</button><button class="btn danger" @click="leave(close)">Sign out</button></div>
      </div>
    </template>
  </Menu>
</template>

<style scoped>
.chip { display: flex; align-items: center; gap: 12px; height: 28px; padding: 0 9px; border-radius: 7px; }
.chip:hover, .chip.on { background: var(--hover); }
.who { display: inline-flex; align-items: center; gap: 4px; color: var(--dim); }
.id { display: grid; }
.id strong { font-weight: 600; color: var(--strong); }
.soon strong, .soon svg { color: var(--needs); }
.limit { display: grid; gap: 3px; padding: 5px 8px; }
.limit small { font-size: 12px; }
.ver { font-size: 12px; }
.leave { width: 290px; }
.leave strong { color: var(--strong); font-weight: 600; }
.row { display: flex; justify-content: flex-end; gap: 8px; padding: 8px; }
.danger { background: var(--red); color: var(--panel); }
.danger:hover:not(:disabled) { background: color-mix(in srgb, var(--red) 88%, var(--strong)); }
@media (max-width: 1080px) { .chip :deep(.track) { display: none; } }
</style>
