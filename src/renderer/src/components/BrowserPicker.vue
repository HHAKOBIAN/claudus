<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { EXTENSION_PAGE, type Browser, type BrowserChoice } from '../../../shared/browsers'
import { change, settings } from '../settings'
import { fail, toast } from '../store'

/** The browsers on this computer, and which of them have the Claude extension. A tab in Claudus is one more choice. */
defineProps<{ forget?: boolean }>()
const all = ref<Browser[]>([])
const look = (): void => void window.api.browsers().then((b) => (all.value = b), () => {})
look()
const usual = computed(() => all.value.find((b) => b.usual))
const list = computed<{ id: BrowserChoice; name: string; about: string; claude?: boolean }[]>(() => [
  { id: '', name: 'The usual one', about: usual.value ? `What this computer opens links with. Now that is ${usual.value.name}.` : 'What this computer opens links with.', claude: usual.value?.claude },
  { id: 'claudus', name: 'Claudus', about: 'In a tab next to the chat.' },
  ...all.value.map((b) => ({ id: b.id, name: b.name, about: '', claude: b.claude }))
])
const none = computed(() => all.value.length > 0 && !all.value.some((b) => b.claude))
/** Where the extension can go: the chosen browser, or else the first that takes it. */
const target = computed(() => all.value.find((b) => b.id === (settings.browser === 'claudus' ? '' : settings.browser || usual.value?.id) && b.claude === false) ?? (none.value ? all.value.find((b) => b.claude === false) : undefined))
const forgetAll = (): void => void window.api.webForget().then((done) => { if (done) toast('Everything that websites stored in Claudus is gone.') }, fail)
const get = (): void => { if (target.value) void window.api.openLink(EXTENSION_PAGE, target.value.id) }
// The extension may just have been added.
addEventListener('focus', look)
onBeforeUnmount(() => removeEventListener('focus', look))
</script>

<template>
  <div class="browsers">
    <div class="list" role="radiogroup" aria-label="Browser for links">
      <button v-for="b in list" :key="b.id" type="button" role="radio" :aria-checked="settings.browser === b.id" @click="change({ browser: b.id })"><i /><strong>{{ b.name }}</strong><span class="dim about">{{ b.about }}</span><span v-if="b.claude" class="tag">Claude extension</span></button>
    </div>
    <p class="dim">A website in a tab can't reach Claudus, your chats or your files. It has sign-ins of its own here, which stay until you remove them. Claudus doesn't warn about dangerous websites as a browser does.<template v-if="forget">{{ ' ' }}<button class="link" @click="forgetAll">Forget what websites stored</button></template></p>
    <p class="dim">With the Claude extension, Claude can work in that browser with your sign-ins, once you connect it with <span class="mono">/chrome</span> in a chat.<template v-if="target">{{ ` ${target.name}` }} doesn't have it. <button class="link" @click="get">Get it for {{ target.name }}</button></template></p>
  </div>
</template>

<style scoped>
.browsers { display: grid; gap: 8px; }
strong { font-weight: 600; color: var(--strong); }
.list { border: 1px solid var(--line); border-radius: 11px; overflow: hidden; }
.list button { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 14px; text-align: left; }
.list button + button { border-top: 1px solid var(--line); }
.list button:hover { background: var(--hover); }
i { flex: none; width: 14px; height: 14px; border-radius: 50%; border: 1.5px solid var(--dim); }
[aria-checked='true'] i { border: 4.5px solid var(--accent); }
.list strong { flex: none; }
.about { flex: 1; min-width: 0; }
.tag { flex: none; padding: 1px 7px; border-radius: 5px; font-size: 11px; color: var(--green); background: color-mix(in srgb, var(--panel) 84%, var(--green)); }
.link { color: var(--accent); }
</style>
