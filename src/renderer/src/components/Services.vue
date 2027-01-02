<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { connectionName, connectionOf, nameFor, otherConnections, refusedAddress, SERVICES } from '../../../shared/services'
import { accountOff, asked, checking, connections, connectOwn, hasAccount, loadServices, pending } from '../services'
import { holder } from '../tools'
import Icon from './Icon.vue'
import ServiceState from './ServiceState.vue'
import ServiceWait from './ServiceWait.vue'

/** Mail, calendar, payments and other services that Claude can use with the sign-in of the person. */
defineEmits<{ open: [id: string] }>()
watch(holder, () => void loadServices(), { immediate: true })

const groups = computed(() => [
  {
    title: 'Through your claude.ai account', items: SERVICES.filter((s) => !s.url),
    about: !hasAccount.value ? 'These need a sign-in with a Claude account. With an API key they are not available.'
      : accountOff.value ? 'They are switched off in the settings of Claude Code, with "disableClaudeAiConnectors".'
      : 'You connect them once on claude.ai. Then Claude has them here, in the browser and on your phone.'
  },
  { title: 'Right from here', items: SERVICES.filter((s) => s.url), about: 'You sign in on the website of the service, and Claude Code keeps the sign-in on this computer.' }
])
const others = computed(() => otherConnections(connections.value))

const url = ref('')
const name = ref('')
/** Until someone writes a name of their own, it follows the address. */
const named = ref(false)
watch(url, (to) => { if (!named.value) name.value = nameFor(to.trim()) })
const wrong = computed(() => (url.value.trim().length > 8 ? refusedAddress(url.value.trim()) : ''))
async function own(): Promise<void> {
  if (!(await connectOwn({ name: name.value.trim(), url: url.value.trim() }))) return
  url.value = name.value = ''
  named.value = false
}
</script>

<template>
  <div class="services">
    <div class="head"><p class="dim">Claude can use these in every chat, with your own sign-in. It asks you before each step, unless you chose that it asks less.</p><button class="btn quiet" :disabled="checking" @click="loadServices"><Icon name="refresh" />{{ checking ? 'Checking…' : 'Check again' }}</button></div>
    <ServiceWait />
    <section v-for="g in groups" :key="g.title">
      <h3>{{ g.title }}</h3><p class="dim">{{ g.about }}</p>
      <ul class="grid"><li v-for="s in g.items" :key="s.id" class="service">
        <button class="what" @click="$emit('open', s.id)"><span class="tile" :style="{ '--brand': s.color }" aria-hidden="true">{{ s.name[0] }}</span><span class="grow"><strong>{{ s.name }}</strong><span class="dim">{{ s.about }}</span></span></button>
        <ServiceState :id="s.id" :connection="connectionOf(connections, s)" />
      </li></ul>
    </section>
    <section v-if="others.length">
      <h3>You have these too</h3>
      <ul class="grid"><li v-for="c in others" :key="c.name" class="service">
        <button class="what" @click="$emit('open', c.name)"><span class="tile" aria-hidden="true">{{ connectionName(c)[0]?.toUpperCase() }}</span><span class="grow"><strong>{{ connectionName(c) }}</strong><span class="dim">{{ c.from === 'account' ? 'From your claude.ai account' : c.from === 'plugin' ? 'Comes with a plugin' : c.host }}</span></span></button>
        <ServiceState :connection="c" />
      </li></ul>
    </section>
    <section>
      <h3>Another one</h3><p class="dim">Many services have an address for this, often called "MCP server". Claudus has not looked at those, so only connect what you trust: Claude reads what it sends.</p>
      <form class="own" @submit.prevent="own"><input v-model="url" type="text" spellcheck="false" placeholder="https://mcp.example.com/mcp" aria-label="Address of the service" /><input v-model="name" type="text" spellcheck="false" placeholder="Name" aria-label="Name of the service" @input="named = true" /><button class="btn" :disabled="!asked || !url.trim() || !name.trim() || !!refusedAddress(url.trim()) || !!pending">Connect</button></form>
      <p v-if="wrong" class="error">{{ wrong }}</p>
    </section>
  </div>
</template>

<style>
/* The page of one service has it too. */
.tile { flex: none; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px; font-weight: 600; color: var(--strong); background: color-mix(in srgb, var(--brand, var(--dim)) 34%, transparent); }
</style>
<style scoped>
.services { display: grid; gap: 20px; }
.head { display: flex; align-items: start; justify-content: space-between; gap: 16px; }
.head .btn { flex: none; margin: -5px -9px 0 0; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 8px; margin-top: 8px; }
.service { display: flex; align-items: center; gap: 10px; padding-right: 12px; border: 1px solid var(--line); border-radius: 10px; }
.service:hover { background: var(--hover); }
.what { flex: 1; min-width: 0; display: flex; align-items: center; gap: 11px; padding: 9px 0 9px 11px; }
.what .grow { display: grid; }
.what .dim { font-size: 12px; }
.own { display: flex; gap: 8px; margin-top: 8px; }
.own input { height: 28px; }
.own input + input { width: 130px; }
</style>
