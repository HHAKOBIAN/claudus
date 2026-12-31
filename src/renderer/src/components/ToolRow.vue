<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ToolUse } from '../../../shared/chat'
import { Plain } from '../Markdown'
import { openPage } from '../docs'
import { openPath, pathMenu } from '../paths'
import { settings } from '../settings'
import Icon from './Icon.vue'

const props = defineProps<{ tool: ToolUse; /** For the person's yes. */ waits?: boolean; /** What is searched for is in here. */ found?: boolean }>()
/** Opened or closed by hand. Until then the settings decide. */
const chosen = ref<boolean>()
const open = computed(() => props.found || (chosen.value ?? ((settings.edits && !!props.tool.diff?.length) || (settings.output && !!props.tool.result && !props.tool.path))))
const more = computed(() => !!(props.tool.detail || props.tool.result || props.tool.diff?.length))

</script>

<template>
  <div class="tool" :class="tool.state">
    <div class="line">
      <button class="sum" :disabled="!more" :aria-expanded="more ? open : undefined" @click="chosen = !open">
        <Icon name="chevron" class="chev" :class="{ down: open, off: !more }" /><span class="verb">{{ tool.verb }}</span>
        <span v-if="!tool.path && !tool.page" class="ellipsis target" :class="{ mono: tool.verb === 'Searched for' }">{{ tool.target }}</span>
      </button>
      <button v-if="tool.path" class="ellipsis file" :title="`Open ${tool.path}\nRight-click for more`" @click="openPath($event, tool.path, tool.added !== undefined || tool.removed !== undefined)" @contextmenu="pathMenu($event, tool.path)">{{ tool.target }}</button>
      <button v-else-if="tool.page" class="ellipsis file" title="Open this page in a tab" @click="openPage(tool.page)">{{ tool.target }}</button>
      <span v-if="tool.added" class="a">+{{ tool.added }}</span><span v-if="tool.removed" class="r">−{{ tool.removed }}</span>
      <span v-if="tool.state === 'failed'" class="r">failed</span>
      <span v-else-if="waits" class="waits"><span class="dot needs" />waits for you</span>
      <span v-else-if="tool.state === 'running'" class="dot working" aria-label="Running" />
    </div>
    <div v-if="open" class="more">
      <pre v-if="tool.detail" class="mono in"><Plain :text="tool.detail" /></pre>
      <pre v-if="tool.diff?.length" class="mono"><span v-for="(l, i) in tool.diff" :key="i" :class="{ plus: l[0] === '+', minus: l[0] === '-' }">{{ l + '\n' }}</span></pre>
      <pre v-if="tool.result" class="mono dim"><Plain :text="tool.result" /></pre>
    </div>
  </div>
</template>

<style scoped>
.line { display: flex; align-items: center; gap: 6px; min-height: 22px; min-width: 0; }
.sum { display: flex; align-items: center; gap: 5px; min-width: 0; color: var(--dim); }
.sum:not(:disabled):hover { color: var(--text); }
.chev { width: 12px; height: 12px; flex: none; }
.chev.down { transform: rotate(90deg); }
.chev.off { visibility: hidden; }
.verb { white-space: nowrap; }
.target { color: var(--text); }
.file { color: var(--accent); }
.file:hover { text-decoration: underline; }
.a, .r { font-size: 12px; font-variant-numeric: tabular-nums; }
.waits { display: flex; align-items: center; gap: 6px; flex: none; font-size: 12px; color: var(--needs); }
.a { color: var(--green); } .r { color: var(--red); }
.more { margin: 2px 0 6px 17px; border-radius: 7px; background: var(--raised); overflow: hidden; }
pre { margin: 0; padding: 7px 10px; font-size: 12px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 280px; overflow-y: auto; user-select: text; }
pre + pre { border-top: 1px solid var(--line); }
.plus, .minus { display: block; margin: 0 -10px; padding: 0 10px; }
.plus { background: color-mix(in srgb, transparent 86%, var(--green)); }
.minus { background: color-mix(in srgb, transparent 86%, var(--red)); }
</style>
