<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { byName, CATALOG, outdated, PARTS, type Added } from '../../../shared/catalog'
import { adds, type ExtensionInfo, type InstallFrom, type Manifest, type Preview, type StarterKind } from '../../../shared/extensions'
import { extensions, inBrowser, running } from '../settings'
import { dispatch, fail, openFolder, openSettings, state, toast } from '../store'
import { added, addedAs, got, holder, letClaudeInstall, loadParts, loadTools, onlyHere, parts, toolsError } from '../tools'
import AccountPick from './AccountPick.vue'
import ExtDetail from './ExtDetail.vue'
import ExtensionPanel from './ExtensionPanel.vue'
import Icon from './Icon.vue'
import MakeExtension from './MakeExtension.vue'
import Modal from './Modal.vue'
import ServiceDetail from './ServiceDetail.vue'
import Services from './Services.vue'
import ToolDetail from './ToolDetail.vue'

type Tab = 'find' | 'services' | 'yours' | 'make'
/** The page of one thing, on top of the list it was opened from. */
type Page = { kind: 'tool'; id: string } | { kind: 'service'; id: string } | { kind: 'ext'; id: string } | { kind: 'settings'; id: string } | { kind: 'preview'; preview: Preview }
const tab = ref<Tab>(state.toServices ? 'services' : state.extension || extensions.value.some((e) => e.asks.length) ? 'yours' : 'find')
/** One can be asked for from elsewhere, such as from a theme or a panel it added. */
const page = ref<Page | null>(extensions.value.some((e) => e.id === state.extension) ? { kind: 'ext', id: state.extension } : null)
state.extension = ''
state.toServices = false
const pageEl = ref<HTMLElement>()
const examples = ref<Manifest[]>([])
void window.api.extExamples().then((m) => (examples.value = m), fail)
void loadTools()
void loadParts()

const refresh = async (): Promise<void> => { extensions.value = await window.api.extensions() }
const openLink = inBrowser
/** What someone added, and what was here from the start. */
const own = computed(() => extensions.value.filter((e) => !e.builtIn))
const lists = computed(() => [{ title: 'For Claudus', all: own.value }, { title: 'Part of Claudus', all: extensions.value.filter((e) => e.builtIn) }].filter((l) => l.all.length))
const infoOf = (id: string): ExtensionInfo | undefined => extensions.value.find((e) => e.id === id)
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
function show(to: Page | null): void {
  if (page.value?.kind === 'preview' && to?.kind !== 'preview') void window.api.extCancel(page.value.preview.token)
  page.value = to
  // The keyboard and a screen reader go along.
  if (to) void nextTick(() => pageEl.value?.focus())
}
onBeforeUnmount(() => show(null))
/** Its own settings lead back to its page. */
const goBack = (): void => show(page.value?.kind === 'settings' ? { kind: 'ext', id: page.value.id } : null)
/** The page with its settings, as long as it is on. */
const setUp = computed(() => { const p = page.value; return p?.kind === 'settings' ? running.value.find((e) => e.id === p.id && e.manifest.settings) : undefined })
function go(to: Tab): void {
  show(null)
  tab.value = to
}

// ---- Tools and skills for Claude ----
const groups = [
  { title: 'Tools for Claude', about: 'What Claude can use while it works, such as a browser.', items: CATALOG.filter((c) => c.server) },
  { title: 'Skills for Claude', about: 'Good ways of working that Claude follows when they fit.', items: CATALOG.filter((c) => !c.server) }
]
async function tool(id: string, run: () => Promise<unknown>, done = ''): Promise<void> {
  if (await act(id, async () => { await run(); await loadTools(holder.value) }) && done) toast(done)
}
const addTool = (id: string): Promise<void> => tool(id, () => window.api.toolAdd(id, holder.value))
const turnTool = (id: string, on: boolean): Promise<void> => tool(id, () => window.api.toolEnable(id, on, holder.value))
async function removeTool(id: string): Promise<void> {
  const name = nameOf(added.value.find((a) => a.id === id))
  await tool(id, () => window.api.toolRemove(id, holder.value), `${name} is removed.`)
  if (page.value?.kind === 'tool' && !byName(page.value.id)) show(null)
}
const nameOf = (a?: Added): string => (a && (byName(a.name)?.name ?? a.name)) ?? ''
/** Needed or wanted programs that aren't on this computer. */
const gaps = computed(() => PARTS.filter((p) => parts.value.some((x) => x.id === p.id && (!x.version || outdated(x)))))
const versionOf = (id: string): string => parts.value.find((p) => p.id === id)?.version ?? ''

// ---- Extensions of Claudus ----
const shown = computed<{ manifest?: Manifest; info?: ExtensionInfo; preview?: Preview }>(() => {
  const p = page.value
  if (p?.kind === 'preview') return { preview: p.preview }
  return p?.kind === 'ext' ? { manifest: examples.value.find((m) => m.id === p.id), info: infoOf(p.id) } : {}
})
const link = ref('')
const prepare = (what: string, from: InstallFrom): Promise<boolean> => act(what, async () => {
  const preview = await window.api.extPrepare(from)
  if (preview) show({ kind: 'preview', preview })
})
async function install(): Promise<void> {
  const p = page.value
  if (!p || p.kind === 'tool' || p.kind === 'service' || p.kind === 'settings') return
  let id = p.kind === 'ext' ? p.id : p.preview.manifest.id
  if (!(await act('install', async () => {
    const token = p.kind === 'ext' ? (await window.api.extPrepare({ kind: 'example', id: p.id }))!.token : p.preview.token
    id = await window.api.extInstall(token)
    await refresh()
  }))) return
  link.value = ''
  page.value = { kind: 'ext', id }
  toast(`${infoOf(id)?.manifest?.name ?? id} is on.`)
}
async function enable(e: ExtensionInfo, on: boolean): Promise<void> {
  // What it asks for is on its page, with the button to allow it.
  if (on && e.asks.length && page.value?.kind !== 'ext') return show({ kind: 'ext', id: e.id })
  await act(e.id, () => window.api.extEnable(e.id, on))
  await refresh()
}
async function remove(e: ExtensionInfo): Promise<void> {
  if (await act(e.id, () => window.api.extRemove(e.id))) {
    show(null)
    await refresh()
    toast(`${e.manifest?.name ?? e.id} was moved to the trash.${infoOf(e.id) ? ' The one of Claudus is back.' : ''}`)
  }
}
function openFiles(path: string): void {
  openFolder(path)
  state.showFiles = true
  state.sideTab = 'files'
}
const edit = (e: ExtensionInfo, close: () => void): Promise<boolean> => act(e.id, async () => { openFiles(await window.api.extEdit(e.id)); close() })

const typed = ref(false)
const create = (name: string, kind: StarterKind, wish: string, close: () => void): Promise<boolean> => act('create', async () => {
  const path = await window.api.extCreate(name, kind)
  close()
  openFiles(path)
  if (wish)
    dispatch(path, {
      prompt: `Build this Claudus extension in the current folder: ${wish}\n\nRead README.md first, it describes the format and everything an extension can do. claudus.json and a working starter are already here. Claudus reloads the extension each time a file is saved.`,
      name: `Extension: ${name.trim()}`.slice(0, 100), model: '', effort: '', permissionMode: 'acceptEdits'
    })
  else toast('Your extension is on. Edit its files and save to see the result.')
})
</script>

<template>
  <Modal title="Extensions" :width="760" :keep="typed && tab === 'make'" @close="state.overlay === 'extensions' && (state.overlay = null)">
    <template #default="{ close }">
      <div class="ext">
        <div v-if="page" ref="pageEl" tabindex="-1" class="page">
          <button class="btn quiet back" @click="goBack"><Icon name="chevron" />{{ page.kind === 'settings' ? infoOf(page.id)?.manifest?.name : 'Back' }}</button>
          <ToolDetail v-if="page.kind === 'tool'" :id="page.id" :busy="busy" @add="addTool" @enable="turnTool" @remove="removeTool" @close="close" />
          <ServiceDetail v-else-if="page.kind === 'service'" :id="page.id" @close="close" />
          <template v-else-if="page.kind === 'settings'">
            <div v-if="setUp" class="setup"><ExtensionPanel shown :key="setUp.rev" :ext="setUp" :panel="{ title: 'Settings', page: setUp.manifest.settings }" /></div>
            <p v-else class="dim">These settings are here while the extension is on.</p>
          </template>
          <ExtDetail v-else :manifest="shown.manifest" :info="shown.info" :preview="shown.preview" :busy="busy" @install="install" @enable="(on) => enable(shown.info!, on)" @remove="remove(shown.info!)" @edit="edit(shown.info!, close)" @settings="show({ kind: 'settings', id: shown.info!.id })" @update="prepare(shown.info!.id, { kind: 'link', url: shown.info!.source! })" @close="close" />
        </div>

        <template v-else>
          <div class="tabs" role="tablist">
            <button role="tab" :aria-selected="tab === 'find'" :class="{ on: tab === 'find' }" @click="go('find')">Discover</button>
            <button role="tab" :aria-selected="tab === 'services'" :class="{ on: tab === 'services' }" @click="go('services')">Services</button>
            <button role="tab" :aria-selected="tab === 'yours'" :class="{ on: tab === 'yours' }" @click="go('yours')">Yours <span class="dim">{{ own.length + added.length }}</span></button>
            <button role="tab" :aria-selected="tab === 'make'" :class="{ on: tab === 'make' }" @click="go('make')">Make your own</button>
            <AccountPick v-if="tab !== 'make'" :model-value="holder" class="whose" title="Tools, skills and services for Claude belong to one account" @update:model-value="loadTools" />
          </div>

          <div v-if="tab === 'find'" class="find">
            <p v-if="toolsError" class="error">{{ toolsError }}</p>
            <section v-for="g in groups" :key="g.title">
              <h3>{{ g.title }}</h3><p class="dim">{{ g.about }}<template v-if="g.title.startsWith('Tools')"> For your mail, calendar or Stripe, see <button class="link" @click="go('services')">Services</button>.</template></p>
              <div class="cards"><button v-for="c in g.items" :key="c.id" class="card" @click="show({ kind: 'tool', id: c.id })"><span class="top"><strong>{{ c.name }}</strong><span v-if="got(c.id)" class="got"><Icon name="check" />{{ got(c.id)!.label }}</span></span><span>{{ c.about }}</span><small>{{ got(c.id)?.from || onlyHere(c.id) || c.maker }}</small></button></div>
            </section>
            <section>
              <h3>For Claudus</h3><p class="dim">Panels, colors and ready-made messages for this window.</p>
              <div class="cards"><button v-for="m in examples" :key="m.id" class="card" @click="show({ kind: 'ext', id: m.id })"><span class="top"><strong>{{ m.name }}</strong><span v-if="infoOf(m.id)" class="got"><Icon name="check" />{{ infoOf(m.id)!.builtIn ? 'Part of Claudus' : 'Added' }}</span></span><span>{{ m.description }}</span><span v-if="m.themes.length" class="dots"><i v-for="t in [...m.themes].sort((a, b) => Number(a.type === 'light') - Number(b.type === 'light')).slice(0, 21)" :key="t.name" :style="{ background: t.colors.accent }" /></span><small>{{ m.author }} · {{ adds(m) }}</small></button></div>
              <form class="row" @submit.prevent="prepare('link', { kind: 'link', url: link })"><input v-model="link" type="text" spellcheck="false" placeholder="One from the internet: github.com/owner/repo" aria-label="Link to a git repository" /><button class="btn" :disabled="!link.trim() || !!busy">{{ busy === 'link' ? 'Downloading…' : 'Continue' }}</button><button type="button" class="btn" :disabled="!!busy" title="A folder with a claudus.json in it" @click="prepare('folder', { kind: 'folder' })">Choose folder…</button></form>
            </section>
            <section v-if="parts.length" :class="{ first: gaps.some((g) => g.needed) }" aria-label="Your computer">
              <h3>Your computer</h3><p class="dim">{{ gaps.length ? 'These programs let Claude do more.' : 'Everything that Claude and these tools need is here.' }}</p>
              <ul>
                <li v-for="p in gaps" :key="p.id"><Icon :name="p.needed ? 'warn' : 'plus'" class="gap" :class="{ needed: p.needed }" /><span class="grow"><strong>{{ p.name }}</strong> <span class="dim">{{ versionOf(p.id) ? `${versionOf(p.id)} is too old. ` : '' }}{{ p.about }}</span></span><button v-if="p.id !== 'claude'" class="btn" @click="close(), letClaudeInstall(p.id)">Let Claude {{ versionOf(p.id) ? 'update' : 'install' }} it</button><button class="btn" @click="openLink(p.get)">Download page</button></li>
              </ul>
              <p class="have"><span v-for="p in PARTS.filter((x) => !gaps.includes(x))" :key="p.id" :title="p.about"><Icon name="check" />{{ p.name }} <span class="dim">{{ versionOf(p.id) === 'installed' ? '' : versionOf(p.id) }}</span></span></p>
            </section>
            <p class="dim more">Claude Code's own list has hundreds more, from many makers. Claudus has not looked at those. Send <span class="mono">/plugin</span> on Claude Code's own screen to see them.</p>
            <p class="dim">ESLint, Prettier and other tools for code belong to your project. The <button class="link" @click="close(), openSettings('code')">settings</button> show which ones it has.</p>
          </div>

          <Services v-else-if="tab === 'services'" @open="(id) => show({ kind: 'service', id })" />

          <div v-else-if="tab === 'yours'">
            <p v-if="!own.length && !added.length" class="dim none">Nothing added yet. <button class="link" @click="go('find')">See what there is</button></p>
            <template v-if="added.length"><h3>For Claude</h3>
              <article v-for="a in added" :key="a.id"><button class="grow" @click="show({ kind: 'tool', id: byName(a.name) && addedAs(a.name) === a ? a.name : a.id })"><strong>{{ nameOf(a) }}</strong><span v-if="a.error" class="error">{{ a.error }}</span><span v-else class="dim">{{ byName(a.name)?.use ?? `From the list "${a.from}"` }}</span></button><input type="checkbox" class="switch" role="switch" :aria-label="`Turn ${nameOf(a)} on or off`" :checked="a.on" :disabled="!!busy" @click.prevent="turnTool(a.id, !a.on)" /></article>
            </template>
            <template v-for="l in lists" :key="l.title"><h3>{{ l.title }}</h3>
              <article v-for="e in l.all" :key="e.id"><button class="grow" @click="show({ kind: 'ext', id: e.id })"><strong>{{ e.manifest?.name ?? e.id }}</strong><span v-if="e.error" class="error">{{ e.error }}</span><span v-else-if="e.asks.length" class="careful">Off until you allow what it asks for.</span><span v-else class="dim">{{ adds(e.manifest!) }}</span></button><input v-if="e.manifest" type="checkbox" class="switch" role="switch" :aria-label="`Turn ${e.manifest.name} on or off`" :checked="e.on" :disabled="!!busy" @click.prevent="enable(e, !e.on)" /></article>
            </template>
          </div>

          <MakeExtension v-else :busy="!!busy" @typed="typed = $event" @create="(n, k, wish) => create(n, k, wish, close)" />
        </template>
      </div>
    </template>
  </Modal>
</template>

<style>
/* Shared by the lists and the pages of one thing. */
.ext h3, .ext h4, .ext strong { margin: 0; font-weight: 600; color: var(--strong); font-size: inherit; }
.ext .grow { flex: 1; min-width: 0; }
.ext .error { color: var(--red); overflow-wrap: anywhere; user-select: text; }
.ext .careful { color: var(--needs); }
.ext .link { color: var(--accent); }
.detail { display: grid; gap: 16px; }
.detail header { display: flex; align-items: center; gap: 8px; }
.ext .detail h3 { font-size: 17px; }
.detail h4 + *, .detail p + .dim { margin-top: 3px; }
.detail .can { list-style: disc; padding-left: 18px; }
.lack { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 12px; border-radius: 9px; background: var(--needs-soft); }
.lack svg { flex: none; color: var(--needs); }
.tries { display: grid; gap: 4px; }
.tries button { display: flex; align-items: center; gap: 9px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 9px; }
.tries button:hover:not(:disabled) { background: var(--hover); }
.tries button .dim { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.tries.off button { padding: 3px 0; border: 0; }
.tries i { width: 14px; height: 14px; margin-right: -14px; border-radius: 50%; border: 1px solid var(--line); }
.tries i + .grow { padding-left: 14px; }
.tries .do { color: var(--accent); }
.tries svg { flex: none; color: var(--dim); }
.detail dl:not(.texts) { display: grid; grid-template-columns: 70px 1fr; gap: 6px 10px; }
.detail dt { color: var(--dim); }
.detail dd .mono { display: block; font-size: 12px; overflow-wrap: anywhere; user-select: text; }
.detail .note { margin-top: 10px; padding: 8px 12px; border-radius: 9px; background: var(--soft); }
.detail summary { color: var(--dim); }
.texts { display: grid; gap: 3px; max-height: 220px; overflow-y: auto; margin-top: 6px; }
.texts dd { margin-bottom: 7px; font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--dim); }
</style>
<style scoped>
.ext { min-height: min(560px, 66vh); }
.page { outline: none; }
.back { margin: 0 0 10px -9px; }
.back svg { rotate: 180deg; }
.setup { height: min(490px, 56vh); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
.tabs { display: flex; gap: 2px; margin: 0 -8px 12px; }
.tabs button { height: 28px; padding: 0 10px; border-radius: 7px; color: var(--dim); }
.tabs button:hover { background: var(--hover); }
.tabs .on { background: var(--control); color: var(--strong); }
.whose { margin: 0 8px 0 auto; }
.find { display: grid; gap: 22px; }
.first { order: -1; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 8px; margin-top: 8px; }
.card { display: flex; flex-direction: column; gap: 3px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px; }
.card:hover { background: var(--hover); }
.card small { margin-top: auto; padding-top: 2px; font-size: 12px; color: var(--dim); }
.top { display: flex; justify-content: space-between; gap: 8px; }
.dots { display: flex; gap: 4px; padding: 3px 0; }
.dots i { width: 8px; height: 8px; border-radius: 50%; }
.got { display: inline-flex; align-items: center; gap: 3px; font-size: 12px; color: var(--green); }
.got svg { width: 13px; }
.row { display: flex; gap: 8px; margin-top: 8px; }
.row input { height: 28px; }
li { display: flex; align-items: center; gap: 8px; padding: 6px 0; }
.gap { flex: none; color: var(--dim); }
.needed { color: var(--needs); }
.have { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: 6px; }
.have > span { display: inline-flex; align-items: center; gap: 5px; }
.have svg { color: var(--green); }
.more { font-size: 12px; }
article { display: flex; align-items: center; gap: 16px; border-top: 1px solid var(--line); }
article .grow { display: grid; gap: 1px; margin: 0 -8px; padding: 9px 8px; border-radius: 7px; }
article .grow:hover { background: var(--hover); }
h3 + article { border-top: 0; }
article ~ h3 { margin-top: 18px; }
.none { padding: 10px 0; }
</style>
