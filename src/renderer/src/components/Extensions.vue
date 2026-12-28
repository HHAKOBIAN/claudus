<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { adds, PERMISSIONS, type ExtensionInfo, type InstallFrom, type Manifest, type Preview, type StarterKind } from '../../../shared/extensions'
import { extensions } from '../settings'
import { dispatch, fail, openFolder, state, toast } from '../store'
import Modal from './Modal.vue'

const tab = ref<'installed' | 'add' | 'make'>(extensions.value.length ? 'installed' : 'add')
const examples = ref<Manifest[]>([])
void window.api.extExamples().then((m) => (examples.value = m), fail)
const installed = computed(() => new Set(extensions.value.map((e) => e.id)))
const refresh = async (): Promise<void> => { extensions.value = await window.api.extensions() }
const busy = ref('')
async function act(what: string, run: () => Promise<unknown>): Promise<boolean> {
  if (busy.value) return false
  busy.value = what
  try {
    await run()
    return true
  } catch (e) {
    fail(e)
    return false
  } finally {
    busy.value = ''
  }
}

// ---- Install: always shows what it adds and may do first ----
const link = ref('')
const preview = ref<Preview | null>(null)
const prepare = (what: string, from: InstallFrom): Promise<boolean> => act(what, async () => { preview.value = await window.api.extPrepare(from) })
async function install(): Promise<void> {
  const p = preview.value!
  if (!(await act('install', () => window.api.extInstall(p.token)))) return
  preview.value = null
  link.value = ''
  await refresh()
  tab.value = 'installed'
  toast(p.manifest.panels.length ? `${p.manifest.name} is on. Its panel is next to Files and Changes.` : `${p.manifest.name} is on.`)
}
function cancel(): void {
  if (preview.value) void window.api.extCancel(preview.value.token)
  preview.value = null
}
onBeforeUnmount(cancel)

// ---- Installed ----
const allow = ref<ExtensionInfo | null>(null)
async function toggle(e: ExtensionInfo, on: boolean): Promise<void> {
  // New permissions need a yes first.
  if (on && e.asks.length) return void (allow.value = e)
  await act(e.id, () => window.api.extEnable(e.id, on))
  await refresh()
}
async function agree(): Promise<void> {
  const e = allow.value!
  allow.value = null
  await act(e.id, () => window.api.extEnable(e.id, true))
  await refresh()
}
const removing = ref('')
async function remove(e: ExtensionInfo): Promise<void> {
  removing.value = ''
  if (await act(e.id, () => window.api.extRemove(e.id))) toast(`${e.manifest?.name ?? e.id} was moved to the trash.`)
  await refresh()
}
async function edit(e: ExtensionInfo, close: () => void): Promise<void> {
  await act(e.id, async () => { show(await window.api.extEdit(e.id)); close() })
}
function show(path: string): void {
  state.folders = [path, ...state.folders.filter((f) => f !== path)]
  openFolder(path)
  state.showFiles = true
  state.sideTab = 'files'
}

// ---- Make one ----
const name = ref('')
const wish = ref('')
const kind = ref<StarterKind>('panel')
const KINDS: { key: StarterKind; name: string; about: string }[] = [
  { key: 'panel', name: 'A panel', about: 'A small page next to your files' },
  { key: 'commands', name: 'Commands', about: 'Prompts you use often, one click away' },
  { key: 'theme', name: 'A theme', about: 'Your own colors' }
]
async function create(close: () => void, build: boolean): Promise<void> {
  await act('create', async () => {
    const path = await window.api.extCreate(name.value, kind.value)
    close()
    show(path)
    if (build)
      dispatch(path, {
        prompt: `Build this Flottille extension in the current folder: ${wish.value.trim()}\n\nRead README.md first, it describes the format and everything an extension can do. flottille.json and a working starter are already here. Flottille reloads the extension each time a file is saved.`,
        name: `Extension: ${name.value.trim()}`.slice(0, 100), model: '', effort: '', permissionMode: 'acceptEdits'
      })
    else toast('Your extension is on. Edit its files and save to see the result.')
  })
}
const RUN = { here: 'Sends', type: 'Types', 'new-agent': 'New agent' }
</script>

<template>
  <Modal title="Extensions" :width="680" :keep="!!(name || wish)" @close="state.overlay === 'extensions' && (state.overlay = null)">
    <template #default="{ close }">
      <section v-if="preview" class="review">
        <h3>{{ preview.replaces ? 'Update' : 'Install' }} {{ preview.manifest.name }}?</h3>
        <p class="dim">Version {{ preview.manifest.version }}{{ preview.replaces ? `, replaces ${preview.replaces}` : '' }}{{ preview.manifest.author ? `, by ${preview.manifest.author}` : '' }}</p>
        <p v-if="preview.manifest.description">{{ preview.manifest.description }}</p>
        <p><strong>Adds</strong> {{ adds(preview.manifest) }}</p>
        <div><strong>It will be able to</strong>
          <ul v-if="preview.manifest.permissions.length" class="can"><li v-for="p in preview.manifest.permissions" :key="p">{{ PERMISSIONS[p] }}</li></ul>
          <p v-else class="dim">Nothing else. It can't see your agents or files, or use the internet.</p>
        </div>
        <p v-if="preview.manifest.permissions.includes('network') && (preview.manifest.permissions.includes('files') || preview.manifest.permissions.includes('agents'))" class="careful">It can read your work and use the internet, so it could send your work somewhere. Only install it if you trust its author.</p>
        <details v-if="preview.manifest.commands.length || preview.manifest.templates.length"><summary>What its commands send to Claude</summary>
          <dl><template v-for="c in preview.manifest.commands" :key="c.title"><dt>{{ c.title }} <span class="dim">{{ RUN[c.run] }}</span></dt><dd class="mono">{{ c.text }}</dd></template>
            <template v-for="t in preview.manifest.templates" :key="t.title"><dt>{{ t.title }} <span class="dim">Agent template</span></dt><dd class="mono">{{ t.prompt }}</dd></template></dl>
        </details>
        <div class="row end"><button class="btn" @click="cancel">Cancel</button><button class="btn primary" :disabled="!!busy" @click="install">{{ preview.replaces ? 'Update' : 'Install' }}</button></div>
      </section>

      <section v-else-if="allow" class="review">
        <h3>Turn on {{ allow.manifest?.name }}?</h3>
        <div><strong>It will be able to</strong><ul class="can"><li v-for="p in allow.manifest?.permissions" :key="p">{{ PERMISSIONS[p] }}</li></ul></div>
        <div class="row end"><button class="btn" @click="allow = null">Cancel</button><button class="btn primary" @click="agree">Allow and turn on</button></div>
      </section>

      <template v-else>
        <div class="tabs" role="tablist">
          <button role="tab" :aria-selected="tab === 'installed'" :class="{ on: tab === 'installed' }" @click="tab = 'installed'">Installed <span class="dim">{{ extensions.length }}</span></button>
          <button role="tab" :aria-selected="tab === 'add'" :class="{ on: tab === 'add' }" @click="tab = 'add'">Add</button>
          <button role="tab" :aria-selected="tab === 'make'" :class="{ on: tab === 'make' }" @click="tab = 'make'">Make your own</button>
        </div>

        <template v-if="tab === 'installed'">
          <p v-if="!extensions.length" class="dim none">Nothing installed yet. Extensions add themes, commands, agent templates and panels.</p>
          <article v-for="e in extensions" :key="e.id">
            <div class="grow">
              <p><strong>{{ e.manifest?.name ?? e.id }}</strong> <span class="dim">{{ e.manifest?.version }}</span></p>
              <p v-if="e.error" class="error">{{ e.error }}</p>
              <template v-else><p class="dim">{{ e.manifest!.description }}</p><p v-if="e.asks.length" class="careful">Off until you allow what it asks for.</p></template>
              <div class="row small">
                <template v-if="removing === e.id"><span>Move it to the trash?</span><button class="btn danger" @click="remove(e)">Remove</button><button class="btn" @click="removing = ''">Keep</button></template>
                <template v-else>
                  <button class="btn quiet" @click="edit(e, close)">Edit</button>
                  <button v-if="e.source" class="btn quiet" :disabled="!!busy" :title="e.source" @click="prepare(e.id, { kind: 'link', url: e.source })">{{ busy === e.id ? 'Checking…' : 'Update' }}</button>
                  <button class="btn quiet" @click="removing = e.id">Remove</button>
                </template>
              </div>
            </div>
            <input v-if="e.manifest" type="checkbox" class="switch" role="switch" :aria-label="`Turn ${e.manifest.name} on or off`" :checked="e.on" :disabled="!!busy" @click.prevent="toggle(e, !e.on)" />
          </article>
        </template>

        <template v-else-if="tab === 'add'">
          <h3>Included with Flottille</h3>
          <article v-for="m in examples" :key="m.id">
            <div class="grow"><p><strong>{{ m.name }}</strong></p><p class="dim">{{ m.description }}</p></div>
            <button class="btn" :disabled="!!busy || installed.has(m.id)" @click="prepare(m.id, { kind: 'example', id: m.id })">{{ installed.has(m.id) ? 'Installed' : 'Install' }}</button>
          </article>
          <h3>From a link</h3>
          <form class="row" @submit.prevent="prepare('link', { kind: 'link', url: link })"><input v-model="link" type="text" spellcheck="false" placeholder="github.com/owner/repo" aria-label="Link to a git repository" /><button class="btn" :disabled="!link.trim() || !!busy">{{ busy === 'link' ? 'Downloading…' : 'Continue' }}</button></form>
          <h3>From this computer</h3>
          <div class="row"><p class="dim grow">A folder with a flottille.json in it.</p><button class="btn" :disabled="!!busy" @click="prepare('folder', { kind: 'folder' })">Choose folder…</button></div>
        </template>

        <form v-else class="make" @submit.prevent="create(close, !!wish.trim())">
          <label>Name<input v-model="name" type="text" maxlength="60" required placeholder="Release notes" /></label>
          <fieldset><legend>Start with</legend>
            <label v-for="k in KINDS" :key="k.key" class="kind" :class="{ on: kind === k.key }"><input v-model="kind" type="radio" name="kind" :value="k.key" class="sr" /><strong>{{ k.name }}</strong><span class="dim">{{ k.about }}</span></label>
          </fieldset>
          <label>What should it do? <span class="opt">Optional. Claude builds it for you.</span><textarea v-model="wish" placeholder="Show the TODO comments of the project, grouped by file. Clicking one opens it." /></label>
          <div class="row end"><button type="button" class="btn" :disabled="!name.trim() || !!busy" @click="create(close, false)">Create and edit it myself</button><button class="btn primary" :disabled="!name.trim() || !wish.trim() || !!busy">Create and let Claude build it</button></div>
        </form>
      </template>
    </template>
  </Modal>
</template>

<style scoped>
h3, strong { font-weight: 600; color: var(--strong); }
.tabs { display: flex; gap: 2px; margin: 0 -8px 8px; }
.tabs button { height: 28px; padding: 0 10px; border-radius: 7px; color: var(--dim); }
.tabs button:hover { background: var(--hover); }
.tabs .on { background: var(--control); color: var(--strong); }
h3:not(.review h3) { margin: 16px 0 6px; }
.tabs + h3 { margin-top: 4px !important; }
article { display: flex; align-items: center; gap: 16px; padding: 9px 0; }
article + article { border-top: 1px solid var(--line); }
.grow { flex: 1; min-width: 0; }
.none { padding: 10px 0; }
.row { display: flex; align-items: center; gap: 8px; }
.row.end { justify-content: flex-end; margin-top: 6px; }
.small { margin: 4px 0 0 -9px; }
.small > span { padding-left: 9px; }
.small .btn { height: 24px; font-size: 12px; }
.small .danger { background: var(--red); color: var(--panel); }
.error { color: var(--red); overflow-wrap: anywhere; user-select: text; }
.careful { color: var(--needs); }
.review { display: grid; gap: 10px; }
.review h3 { font-size: 15px; }
.can { list-style: disc; padding-left: 18px; }
summary { color: var(--dim); }
dl { display: grid; gap: 3px; max-height: 220px; overflow-y: auto; margin-top: 6px; }
dd { margin-bottom: 7px; font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--dim); }
.make { display: grid; gap: 14px; padding-top: 4px; }
.make > label { display: grid; gap: 5px; color: var(--dim); }
.make input, .make textarea { color: var(--text); }
.make textarea { min-height: 76px; }
.opt { color: var(--faint); }
fieldset { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 0; padding: 0; border: 0; }
legend { padding: 0 0 5px; color: var(--dim); }
.kind { position: relative; display: grid; padding: 8px 10px; border: 1px solid var(--line); border-radius: 9px; }
.kind .dim { font-size: 12px; }
.kind:hover { background: var(--hover); }
.kind.on { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
.kind:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
