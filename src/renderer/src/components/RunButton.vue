<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { Stack, Task } from '../../../shared/stacks'
import { tip } from '../keys'
import { act, active, letClaudeFind, look, main, menu, runningAs, stacks, start, stop } from '../run'
import { root } from '../store'
import { inBrowser } from '../settings'
import { here, servers, short } from '../web'
import Icon, { type IconName } from './Icon.vue'
import Menu from './Menu.vue'

const drop = ref<InstanceType<typeof Menu>>()
onMounted(() => { menu.show = () => drop.value?.show() })
const label = computed(() => (active.value ? (active.value.stopping ? 'Stopping…' : 'Stop') : main.value?.name ?? 'Run'))
const title = computed(() => (active.value ? tip(`Stop ${active.value.task!.command}`, 'stop-run') : main.value ? tip(main.value.command, 'run') : 'Choose what to run'))
const click = (): void => (active.value ? stop(active.value) : act('run'))
const icon = (t: Task): IconName => (t.role === 'run' ? 'play' : t.role === 'test' || t.role === 'check' ? 'check' : t.role === 'install' ? 'down' : 'command')
const shown = (s: Stack): Task[] => s.tasks.filter((t) => t.role !== 'more')
const more = (s: Stack): Task[] => s.tasks.filter((t) => t.role === 'more')
const link = inBrowser
</script>

<template>
  <div v-if="root" class="split">
    <button class="btn quiet go" :class="{ live: active }" :title="title" :aria-label="label" @click="click"><Icon :name="active ? 'stop' : 'play'" /><span class="label">{{ label }}</span></button>
    <Menu ref="drop" label="Run, build and test" :hint="tip('Run, build and test', 'tasks')" opens="tasks">
      <template #button="{ open }"><span class="arrow" :class="{ on: open }"><Icon name="down" /></span></template>
      <template #default="{ close }">
        <div class="tasks" @vue:mounted="look(true)">
          <template v-if="servers.length"><button v-for="s in servers" :key="s" class="entry" @click="close(), here(s)"><Icon name="globe" /><strong>See {{ short(s) }}</strong><small>In a tab next to the chat</small></button><hr /></template>
          <section v-for="s in stacks" :key="s.dir + s.name">
            <h3>{{ s.name }}<span v-if="s.dir" class="dim">{{ s.dir }}</span></h3>
            <p v-if="s.missing" class="missing">{{ s.missing.name }} was not found on this computer. <button class="link" @click="link(s.missing.get)">Get {{ s.missing.name }}</button></p>
            <template v-for="(list, i) in [shown(s), more(s)]" :key="i">
              <component :is="i ? 'details' : 'div'" v-if="list.length">
                <summary v-if="i">{{ list.length }} more</summary>
                <button v-for="t in list" :key="t.id" class="entry" :disabled="!!s.missing" @click="close(), start(t)">
                  <span v-if="runningAs(t)" class="dot working" /><Icon v-else :name="icon(t)" />
                  <strong>{{ t.name }}<span v-if="runningAs(t)" class="dim"> · running, show it</span></strong><small class="mono">{{ t.command }}</small>
                </button>
              </component>
            </template>
          </section>
          <p v-if="!stacks.length" class="dim">Claudus does not recognise how this project is started.</p>
          <hr />
          <button class="entry" @click="close(), letClaudeFind()"><Icon name="spark" /><strong>Let Claude get it running</strong><small>Opens a chat with the request, for you to send</small></button>
        </div>
      </template>
    </Menu>
  </div>
</template>

<style scoped>
.split { display: flex; align-items: center; }
.go { padding-right: 5px; border-radius: 7px 3px 3px 7px; }
.go.live { color: var(--strong); }
.go.live svg { color: var(--red); }
.arrow { display: grid; place-items: center; width: 18px; height: 28px; border-radius: 3px 7px 7px 3px; color: var(--dim); }
.arrow:hover, .arrow.on { background: var(--hover); color: var(--strong); }
.tasks { width: 300px; }
section + section { margin-top: 6px; border-top: 1px solid var(--line); padding-top: 4px; }
h3 { display: flex; gap: 8px; padding: 5px 8px 3px; font-weight: 600; color: var(--strong); }
h3 span { font-weight: 400; }
.entry small.mono { font-size: 11px; overflow-wrap: anywhere; user-select: text; }
.entry .dot { justify-self: center; }
.missing { color: var(--needs); }
.link { color: var(--accent); }
.link:hover { text-decoration: underline; }
summary { padding: 4px 8px 4px 11px; color: var(--dim); border-radius: 6px; }
summary:hover { background: var(--control); }
@media (max-width: 1240px) { .label { display: none; } }
</style>
