<script setup lang="ts">
import { checking, loadServices, openAgain, pending, servicesError, stopWaiting } from '../services'
import Icon from './Icon.vue'
</script>

<template>
  <div v-if="pending" class="lack" role="status">
    <Icon name="globe" />
    <p v-if="pending.how === 'page'" class="grow">Sign in to {{ pending.name }} in your browser. It goes on here by itself.</p>
    <p v-else class="grow">Connect {{ pending.name }} on claude.ai, then come back here. {{ checking ? 'Checking…' : '' }}</p>
    <button v-if="pending.how === 'claude'" class="btn" :disabled="checking" @click="loadServices">Check again</button>
    <button class="btn" @click="openAgain">Open the page again</button>
    <button class="btn quiet" @click="stopWaiting">Cancel</button>
  </div>
  <p v-else-if="servicesError" class="error" role="alert">{{ servicesError }}</p>
</template>
