<script setup lang="ts">
import { computed } from 'vue'
import { connectionName, serviceById, type Connection } from '../../../shared/services'
import { accountOff, asked, connect, hasAccount, pending, signInTo } from '../services'
import Icon from './Icon.vue'

/** Whether Claude can use a service, and the button to change that. id: one of the list, for what is not connected yet. */
const props = defineProps<{ id?: string; connection?: Connection; primary?: boolean }>()
const service = computed(() => serviceById(props.id ?? ''))
const key = computed(() => props.id ?? props.connection?.name ?? '')
const name = computed(() => service.value?.name ?? (props.connection ? connectionName(props.connection) : ''))
const waits = computed(() => pending.value?.key === key.value)
const cant = computed(() => !!pending.value || !asked.value || (!!service.value && !service.value.url && (!hasAccount.value || accountOff.value)))
</script>

<template>
  <span v-if="waits" class="state dim"><span class="dot working" />In your browser</span>
  <span v-else-if="connection?.link === 'connected'" class="state on"><Icon name="check" />Connected</span>
  <span v-else-if="connection?.link === 'off'" class="state dim">Off</span>
  <span v-else-if="connection?.link === 'failed'" class="state bad">No answer</span>
  <button v-else-if="connection" class="btn" :class="{ primary }" :disabled="!!pending" :aria-label="`Sign in to ${name}`" @click="signInTo(connection, key)">Sign in</button>
  <button v-else class="btn" :class="{ primary }" :disabled="cant" :aria-label="`Connect ${name}`" @click="connect(key)">Connect</button>
</template>

<style scoped>
.state { display: inline-flex; align-items: center; gap: 5px; flex: none; font-size: 12px; }
.on { color: var(--green); }
.on svg { width: 13px; }
.bad { color: var(--red); }
</style>
