<script setup lang="ts">
import { accounts, several } from '../accounts'

/** For windows about one account, when there are several. */
const account = defineModel<string>({ required: true })
</script>

<template>
  <label v-if="several" class="pick"><span class="dim">Account</span><select v-model="account"><option v-for="p in accounts.list" :key="p.id" :value="p.id">{{ p.name }}</option></select></label>
</template>

<style scoped>
.pick { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; }
select { width: auto; height: 28px; }
</style>
