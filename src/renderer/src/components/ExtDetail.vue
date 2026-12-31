<script setup lang="ts">
import { computed, ref } from 'vue'
import { PERMISSIONS, type ExtensionInfo, type Manifest, type Preview, type Template } from '../../../shared/extensions'
import { newChat } from '../chat'
import { runCommand } from '../commands'
import { change, settings } from '../settings'
import { openSettings, state } from '../store'
import Icon from './Icon.vue'
import ThemeSwatch from './ThemeSwatch.vue'

/** An extension of Claudus: before it is installed, or with everything it added. */
const props = defineProps<{ manifest?: Manifest; info?: ExtensionInfo; preview?: Preview; busy: string }>()
const emit = defineEmits<{ install: []; enable: [on: boolean]; remove: []; edit: []; update: []; settings: []; close: [] }>()
const m = computed(() => props.preview?.manifest ?? props.info?.manifest ?? props.manifest)
const on = computed(() => !props.preview && !!props.info?.on)
/** What it asks for has to be on screen before the person says yes. */
const asking = computed(() => !!props.preview || !props.info || !!props.info.asks.length)
const could = computed(() => m.value?.permissions ?? [])
/** It added something that has a place in the settings, or settings of its own. */
const hasMore = computed(() => !!m.value && !!(m.value.settings || m.value.themes.length || m.value.panels.length || m.value.commands.length || m.value.templates.length))
const onlyThemes = computed(() => !!m.value?.themes.length && !m.value.panels.length && !m.value.commands.length && !m.value.templates.length)
const sure = ref(false)
const RUN = { here: 'Sent to the chat on screen', type: 'Typed, and you send it', 'new-agent': 'Opens a new chat' }

function panel(i: number): void {
  state.showFiles = true
  state.sideTab = `ext:${m.value!.id}:${i}`
  emit('close')
}
function start({ prompt, model, effort, permissionMode }: Template): void {
  emit('close')
  newChat({ prompt, model, effort, permissionMode })
}
</script>

<template>
  <section class="detail">
    <header>
      <div class="grow">
        <h3>{{ m?.name ?? info?.id }}</h3>
        <p v-if="m && info?.builtIn" class="dim">Part of Claudus</p>
        <p v-else-if="m" class="dim">{{ preview?.replaces ? `Version ${m.version}, replaces ${preview.replaces}` : `Version ${m.version}` }}{{ m.author ? `, by ${m.author}` : '' }}</p>
      </div>
      <button v-if="preview || !info" class="btn primary" :disabled="!!busy" @click="$emit('install')">{{ preview?.replaces ? 'Update' : 'Add' }}</button>
      <template v-else>
        <template v-if="sure"><span>Move it to the trash?</span><button class="btn danger" :disabled="!!busy" @click="$emit('remove')">Remove</button><button class="btn" @click="sure = false">Keep</button></template>
        <template v-else>
        <button class="btn quiet" :title="info.builtIn ? 'Makes a copy for you to change. Removing it brings this one back.' : undefined" @click="$emit('edit')">{{ info.builtIn ? 'Edit a copy' : 'Edit' }}</button>
        <button v-if="info.source" class="btn quiet" :disabled="!!busy" :title="info.source" @click="$emit('update')">{{ busy === info.id ? 'Checking…' : 'Update' }}</button>
        <button v-if="!info.builtIn" class="btn quiet" :disabled="!!busy" @click="sure = true">Remove</button>
        <button v-if="info.asks.length" class="btn primary" :disabled="!!busy" @click="$emit('enable', true)">Allow and turn on</button>
        <input v-else-if="m" type="checkbox" class="switch" role="switch" :aria-label="`Turn ${m.name} on or off`" :checked="info.on" :disabled="!!busy" @click.prevent="$emit('enable', !info.on)" />
        </template>
      </template>
    </header>
    <p v-if="m?.description">{{ m.description }}</p>
    <p v-if="info?.error && !preview" class="error">{{ info.error }}</p>

    <div v-if="m && asking">
      <h4>It will be able to</h4>
      <ul v-if="could.length" class="can"><li v-for="p in could" :key="p">{{ PERMISSIONS[p] }}</li></ul>
      <p v-else class="dim">Nothing else. It can't see your agents or files, or use the internet.</p>
      <p v-if="could.includes('network') && (could.includes('files') || could.includes('agents'))" class="careful">It can read your work and use the internet, so it could send your work somewhere. Only add it if you trust its author.</p>
    </div>

    <div v-if="m && on && hasMore" class="manage">
      <button v-if="m.settings" class="btn" @click="$emit('settings')"><Icon name="settings" />Settings of this extension</button>
      <button v-if="m.themes.length" class="btn" @click="openSettings('look')"><Icon name="layout" />All themes</button>
      <button class="btn" @click="openSettings('shortcuts', m.name)"><Icon name="keyboard" />Set shortcuts</button>
    </div>

    <div v-if="m?.themes.length">
      <h4>{{ m.themes.length === 1 ? 'Its theme' : `Its ${m.themes.length} themes` }}</h4>
      <div class="themes"><button v-for="t in m.themes" :key="t.name" :disabled="!on" :title="t.name" :aria-pressed="on && settings.theme === `${m.id}/${t.name}`" @click="change({ theme: `${m.id}/${t.name}` })"><ThemeSwatch :theme="t" /><span>{{ t.name }}</span></button></div>
    </div>

    <div v-if="m && !onlyThemes" class="tries" :class="{ off: !on }">
      <h4>{{ on ? 'Use it' : 'What it adds' }}</h4>
      <button v-for="(p, i) in m.panels" :key="p.page" :disabled="!on" @click="panel(i)"><span class="grow"><strong>{{ p.title }}</strong><span class="dim">A panel next to Files and Changes</span></span><span v-if="on" class="do">Show</span></button>
      <button v-for="t in m.templates" :key="t.title" :disabled="!on" :title="t.prompt" @click="start(t)"><span class="grow"><strong>{{ t.title }}</strong><span class="dim">{{ t.about || 'A start for a new chat' }}</span></span><span v-if="on" class="do">Start</span></button>
      <button v-for="c in m.commands" :key="c.title" :disabled="!on" :title="c.text" @click="$emit('close'), runCommand(c)"><span class="grow"><strong>{{ c.title }}</strong><span class="dim">{{ c.about ? `${c.about}. ` : '' }}{{ RUN[c.run] }}</span></span><span v-if="on" class="do">Run</span></button>
      <p v-if="on && m.commands.length" class="dim">These are also in “Commands and files” at the top of the window.</p>
      <p v-if="on && m.templates.length" class="dim">New chats offer the starts above the message.</p>
      <details v-if="asking && (m.commands.length || m.templates.length)"><summary>What these send to Claude</summary>
        <dl class="texts"><template v-for="c in m.commands" :key="c.title"><dt>{{ c.title }}</dt><dd class="mono">{{ c.text }}</dd></template><template v-for="t in m.templates" :key="t.title"><dt>{{ t.title }}</dt><dd class="mono">{{ t.prompt }}</dd></template></dl>
      </details>
      <p v-if="!m.panels.length && !m.themes.length && !m.templates.length && !m.commands.length" class="dim">Nothing yet.</p>
    </div>
  </section>
</template>

<style scoped>
.manage { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
