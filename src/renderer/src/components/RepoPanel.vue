<script setup lang="ts">
import { computed, ref } from 'vue'
import { explain, worst } from '../../../shared/repo'
import { now } from '../account'
import { checkRepo, state } from '../store'
import Icon, { type IconName } from './Icon.vue'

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
  if (!checkedAt) return `${remote[0].toUpperCase()}${remote.slice(1)} not checked yet`
  const m = Math.max(0, Math.floor((now.value - checkedAt) / 60000))
  return `${remote[0].toUpperCase()}${remote.slice(1)} checked ${m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} days ago`}`
})
</script>

<template>
  <section class="repo" aria-label="Git status">
    <header>
      <button class="title" :aria-expanded="open" @click="toggle"><Icon name="chevron" class="chev" :class="{ down: open }" /><strong>Git</strong><span v-if="!open" class="ellipsis" :class="tone">{{ lines[0].text }}</span><span v-else-if="state.repo.branch" class="ellipsis dim" :title="state.repo.branch">{{ state.repo.branch }}</span></button>
      <button v-if="state.repo.remote" class="btn quiet" :disabled="state.checking" :title="`Ask ${state.repo.remote} for news. Nothing here is changed.`" @click="checkRepo"><Icon name="refresh" :class="{ spin: state.checking }" />{{ state.checking ? 'Checking' : 'Check' }}</button>
    </header>
    <div v-if="open" class="body">
      <p v-if="state.repoError" class="row warn" role="alert"><Icon name="warn" /><span>{{ state.repoError }}</span></p>
      <ul aria-live="polite">
        <li v-for="l in lines" :key="l.text" class="row" :class="l.tone"><span v-if="l.tone === 'info'" class="spot" /><Icon v-else :name="ICONS[l.tone]" /><span>{{ l.text }}<small v-if="l.hint">{{ l.hint }}</small></span></li>
      </ul>
      <p v-if="checked" class="when">{{ checked }}</p>
    </div>
  </section>
</template>

<style scoped>
.repo { flex: none; max-height: 45%; overflow-y: auto; border-top: 1px solid var(--line); }
header { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 4px 6px 4px 8px; }
.title { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; height: 28px; }
.title strong { font-weight: 600; color: var(--strong); }
.title span { font-size: 12px; }
.chev { width: 12px; color: var(--dim); flex: none; }
.down { transform: rotate(90deg); }
.body { padding: 0 12px 10px 10px; }
.row { display: grid; grid-template-columns: 16px 1fr; gap: 7px; padding: 3px 0; }
.row svg { margin-top: 1px; }
.row span { min-width: 0; overflow-wrap: anywhere; user-select: text; }
.row small { display: block; font-size: 12px; color: var(--dim); }
.good svg { color: var(--green); } .spot { width: 5px; height: 5px; margin-top: 7px; border-radius: 50%; background: var(--dim); justify-self: center; }
.warn svg, .title .warn { color: var(--needs); } .bad svg, .title .bad { color: var(--red); } .title .good, .title .info { color: var(--dim); }
.when { padding: 3px 0 0 23px; font-size: 12px; color: var(--dim); }
.spin { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
</style>
