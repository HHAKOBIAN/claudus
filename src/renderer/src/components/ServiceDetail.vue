<script setup lang="ts">
import { computed, ref } from 'vue'
import { connectionName, connectionOf, serviceById } from '../../../shared/services'
import { newChat } from '../chat'
import { checking, connections, disconnect, loadServices, ON_CLAUDE, pending } from '../services'
import { inBrowser } from '../settings'
import Icon from './Icon.vue'
import ServiceState from './ServiceState.vue'
import ServiceWait from './ServiceWait.vue'

/** One service: of the list, or what Claude Code calls one that is connected. */
const props = defineProps<{ id: string }>()
defineEmits<{ close: [] }>()
const service = computed(() => serviceById(props.id))
const connection = computed(() => (service.value ? connectionOf(connections.value, service.value) : connections.value.find((c) => c.name === props.id)))
const name = computed(() => service.value?.name ?? (connection.value ? connectionName(connection.value) : props.id))
const ready = computed(() => connection.value?.link === 'connected')
const FROM = { account: 'It belongs to your claude.ai account, so it is managed there.', plugin: 'It comes with a plugin that you added to Claude Code.', yours: 'It is in Claude Code for all your projects.' }
/** Someone wants to disconnect, and has not confirmed it yet. */
const sure = ref(false)
const leaving = ref(false)
async function leave(): Promise<void> {
  if (!connection.value) return
  leaving.value = true
  if (await disconnect(connection.value, name.value)) sure.value = false
  leaving.value = false
}
</script>

<template>
  <section class="detail">
    <header>
      <span class="tile" :style="{ '--brand': service?.color }" aria-hidden="true">{{ name[0]?.toUpperCase() }}</span>
      <div class="grow">
        <h3>{{ name }}</h3>
        <p class="dim">{{ service?.about ?? connection?.host }}<template v-if="service">{{ ' ' }}<button class="link" @click="inBrowser(service.docs)">About this connection</button></template></p>
      </div>
      <button v-if="connection?.link === 'failed'" class="btn" :disabled="checking" @click="loadServices">{{ checking ? 'Checking…' : 'Try again' }}</button>
      <ServiceState :id="service?.id" :connection="connection" primary />
    </header>
    <ServiceWait />
    <p v-if="connection?.link === 'failed'" class="note">{{ name }} did not answer. It can be down for a moment, or your network does not let it through.</p>

    <template v-if="service">
      <div><h4>What Claude can do there</h4><p>{{ service.can }}</p></div>
      <p v-if="service.note" class="note">{{ service.note }}</p>
      <div class="tries" :class="{ off: !ready }">
        <h4>{{ ready ? 'Try it' : 'What you can ask once it is connected' }}</h4>
        <button v-for="t in service.tries" :key="t.title" :disabled="!ready" @click="$emit('close'), newChat({ prompt: t.prompt })"><span class="grow"><strong>{{ t.title }}</strong><span class="dim">{{ t.prompt.trim() }}</span></span><Icon v-if="ready" name="chevron" /></button>
        <p v-if="ready" class="dim">Opens a new chat with this message. You can change it before you send it.</p>
      </div>
    </template>
    <div>
      <h4>Good to know</h4>
      <dl>
        <dt>Sign-in</dt><dd>{{ service && !service.url ? 'You sign in on claude.ai, and it stays there.' : 'You sign in on their website. Claude Code keeps the sign-in on this computer, not Claudus.' }}</dd>
        <dt>Sends</dt><dd>What Claude asks for goes to {{ name }}. What comes back goes to Claude, like your files do.</dd>
        <dt>Asks</dt><dd>Claude asks you before each step there, unless you allowed it or chose that it asks less.</dd>
        <dt>Chats</dt><dd>Every chat you start from now on has it. For a chat that is open already, send <span class="mono inline">/reload-plugins --force</span> there.</dd>
      </dl>
    </div>
    <div v-if="connection && connection.link !== 'off'" class="leave">
      <p class="grow dim">{{ sure ? (connection.from === 'plugin' ? `Claude can't use ${name} any more until you sign in again.` : `Claude can't use ${name} any more, and Claude Code forgets the sign-in.`) : FROM[connection.from] }}</p>
      <button v-if="connection.from === 'account'" class="btn" @click="inBrowser(ON_CLAUDE)">Manage it on claude.ai</button>
      <template v-else-if="sure"><button class="btn danger" :disabled="leaving" @click="leave">{{ leaving ? 'One moment…' : connection.from === 'plugin' ? 'Sign out' : 'Disconnect' }}</button><button class="btn" :disabled="leaving" @click="sure = false">Keep</button></template>
      <button v-else-if="connection.from === 'yours' || ready" class="btn" :disabled="!!pending" @click="sure = true">{{ connection.from === 'plugin' ? 'Sign out…' : 'Disconnect…' }}</button>
    </div>
  </section>
</template>

<style scoped>
.leave { display: flex; align-items: center; gap: 8px; padding-top: 12px; border-top: 1px solid var(--line); }
.detail dd .inline { display: inline; white-space: nowrap; }
</style>
