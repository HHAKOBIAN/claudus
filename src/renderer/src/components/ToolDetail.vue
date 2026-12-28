<script setup lang="ts">
import { computed } from 'vue'
import { byName } from '../../../shared/catalog'
import { newChat } from '../chat'
import { added, addedAs, lacks, letClaudeInstall, partOf, parts } from '../tools'
import Icon from './Icon.vue'

/** A tool or skill for Claude, by its name, or by the name Claude Code gives it when it comes from elsewhere. */
const props = defineProps<{ id: string; busy: string }>()
defineEmits<{ add: [id: string]; enable: [id: string, on: boolean]; remove: [id: string]; close: [] }>()
const item = computed(() => byName(props.id))
const have = computed(() => (item.value ? addedAs(item.value.id) : added.value.find((a) => a.id === props.id)))
const needs = computed(() => (item.value ? lacks(item.value) : []))
const link = (url: string): void => void window.api.openLink(url)
const date = computed(() => item.value && new Date(`${item.value.read}T12:00`).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }))
const line = computed(() => (item.value?.server && 'command' in item.value.server ? [item.value.server.command, ...item.value.server.args].join(' ') : item.value?.server && 'url' in item.value.server ? item.value.server.url : ''))
</script>

<template>
  <section class="detail">
    <header>
      <div class="grow">
        <h3>{{ item?.name ?? have?.name }}</h3>
        <p class="dim">{{ item ? `${item.server ? 'Tool' : 'Skill'} by ${item.maker}` : `From the list "${have?.from}"` }}<template v-if="item"> · <button class="link" @click="link(item.source)">See its files</button></template></p>
      </div>
      <button v-if="!have" class="btn primary" :disabled="!!busy" @click="$emit('add', id)">{{ busy === id ? 'Adding…' : 'Add' }}</button>
      <template v-else>
        <button class="btn quiet" :disabled="!!busy" @click="$emit('remove', have.id)">Remove</button>
        <input type="checkbox" class="switch" role="switch" :aria-label="`Turn ${item?.name ?? have.name} on or off`" :checked="have.on" :disabled="!!busy" @click.prevent="$emit('enable', have.id, !have.on)" />
      </template>
    </header>
    <p v-if="item">{{ item.about }}</p>
    <p v-if="have?.error" class="error">{{ have.error }}</p>

    <div v-for="n in needs" :key="n" class="lack">
      <Icon name="warn" /><p class="grow">{{ parts.find((p) => p.id === n)?.version ? `It needs a newer ${partOf(n).name} than the ${parts.find((p) => p.id === n)?.version} on this computer.` : `It needs ${partOf(n).name}, which is not on this computer.` }}</p>
      <button class="btn" @click="$emit('close'), letClaudeInstall(n)">Let Claude {{ parts.find((p) => p.id === n)?.version ? 'update' : 'install' }} it</button><button class="btn" @click="link(partOf(n).get)">Download page</button>
    </div>

    <template v-if="item">
      <div>
        <h4>How to use it</h4>
        <p>{{ item.use }}</p>
        <p v-if="have" class="dim">Every chat you start from now on has it. For a chat that is open already, send <span class="mono">/reload-plugins --force</span> there.</p>
      </div>
      <div class="tries" :class="{ off: !have?.on }">
        <h4>{{ have?.on ? 'Try it' : 'What you can ask once it is added' }}</h4>
        <button v-for="t in item.tries" :key="t.title" :disabled="!have?.on" @click="$emit('close'), newChat({ prompt: t.prompt })"><span class="grow"><strong>{{ t.title }}</strong><span class="dim">{{ t.prompt.trim() }}</span></span><Icon v-if="have?.on" name="chevron" /></button>
        <p v-if="have?.on" class="dim">Opens a new chat with this message. You can change it before you send it.</p>
      </div>
      <div>
        <h4>Good to know</h4>
        <dl>
          <dt>Runs</dt><dd>{{ item.runs }}<span v-if="line" class="mono dim">{{ line }}</span></dd>
          <dt>Sends</dt><dd>{{ item.sends }}</dd>
          <dt v-if="item.needs.length">Needs</dt><dd v-if="item.needs.length">{{ item.needs.map((n) => partOf(n).name).join(' and ') }}</dd>
          <dt>Checked</dt><dd>{{ item.server ? `What it does and sends, on ${date}. Not every line of its code.` : `Its text and programs were read in full, on ${date}. You get exactly what was read.` }}</dd>
        </dl>
        <p v-if="item.note" class="note">{{ item.note }}</p>
      </div>
    </template>
    <p v-else class="dim">You added this one outside of this window, so Claudus knows little about it.</p>
  </section>
</template>
