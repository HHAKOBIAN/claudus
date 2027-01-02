<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { CATALOG, PARTS, type CatalogItem, type PartId } from '../../../shared/catalog'
import { USUAL } from '../../../shared/breaks'
import { CODE_SIZES } from '../../../shared/settings'
import { installCommand } from '../../../shared/setup'
import { megabytes, speechModel } from '../../../shared/speech'
import logo from '../../../../build/icon.svg'
import { account, external, planName, refreshAccount, signIn } from '../account'
import { refreshModels } from '../models'
import { change, inBrowser, resizeCode, settings } from '../settings'
import { chosen, getModel, isThere, speech } from '../speech'
import { closePane, dispatch, fail, folderName, installClaude, pickFolder, project, state, toast } from '../store'
import { got, holder, lacks, loadParts, loadTools, onlyHere, partOf, parts } from '../tools'
import { DETAIL, MODES, REMOTE } from '../words'
import BrowserPicker from './BrowserPicker.vue'
import Icon from './Icon.vue'
import PlacePicker from './PlacePicker.vue'
import SpeechPicker from './SpeechPicker.vue'
import TerminalView from './TerminalView.vue'
import ThemePicker from './ThemePicker.vue'

/** Shown on a new install, and again from Settings. Every step has a choice already, so nothing has to be answered. */
const STEPS = [
  { id: 'claude', name: 'Claude Code' }, { id: 'look', name: 'Look' }, { id: 'files', name: 'Files' }, { id: 'browser', name: 'Browser' },
  { id: 'chats', name: 'Chats' }, { id: 'videos', name: 'Videos' }, { id: 'tools', name: 'Tools and skills' }, { id: 'start', name: 'Your project' }
] as const
const first = !settings.guided
const mac = window.api.platform === 'darwin'
const at = ref(0)
const step = computed(() => STEPS[at.value].id)
const dialog = ref<HTMLDialogElement>()
const title = ref<HTMLElement>()
onMounted(() => { dialog.value?.showModal(); title.value?.focus(); void look() })
function go(to: number): void {
  at.value = to
  // The keyboard and a screen reader go along.
  void nextTick(() => title.value?.focus())
}
const open = inBrowser

// ---- Claude Code ----
const looking = ref(true)
const versionOf = (id: PartId): string => parts.value.find((p) => p.id === id)?.version ?? ''
const installed = computed(() => !!versionOf('claude'))
const signedIn = computed(() => installed.value && !!account.value?.signedIn)
const git = PARTS.find((p) => p.id === 'git')!
const command = installCommand(window.api.platform)
/** What runs in here: the installer, or Claude Code's sign-in. */
const pane = computed(() => state.panes.find((p) => p.guide))
const failed = computed(() => !!pane.value?.exit)
const running = (kind: 'install' | 'login'): boolean => pane.value?.req.kind === kind && pane.value.exit === undefined
/** The installer says it worked, but Claude Code is not where Claudus looks. */
const lost = computed(() => pane.value?.req.kind === 'install' && pane.value.exit === 0 && !installed.value && !looking.value)
const stopPane = (): void => state.panes.filter((p) => p.guide).forEach((p) => closePane(p.id))
async function look(): Promise<void> {
  looking.value = true
  await loadParts()
  if (installed.value) {
    // Everything that Claude Code could not answer before.
    await Promise.all([refreshAccount(), window.api.refresh()]).catch(fail)
    void refreshModels()
    void loadTools()
  }
  looking.value = false
}
function install(): void {
  stopPane()
  installClaude()
}
function enter(console = false): void {
  stopPane()
  signIn(console, true)
}
watch(() => pane.value?.exit, async (code) => {
  const p = pane.value
  if (code !== 0 || p?.req.kind !== 'install') return
  await look()
  if (installed.value) closePane(p.id)
})
const copy = (): void => void navigator.clipboard.writeText(command).then(() => toast('Copied.'), fail)

// ---- Tools ----
const FIRST = ['playwright', 'context7', 'frontend-design']
const tools = [...CATALOG].sort((a, b) => Number(FIRST.includes(b.id)) - Number(FIRST.includes(a.id)))
const adding = ref('')
async function add(c: CatalogItem): Promise<void> {
  adding.value = c.id
  try {
    await window.api.toolAdd(c.id, holder.value)
    await loadTools()
  } catch (e) {
    fail(e)
  } finally {
    adding.value = ''
  }
}

// ---- The project, and the check ----
const folder = ref(project.value ?? state.folder ?? '')
const choose = async (): Promise<void> => { folder.value = (await pickFolder()) ?? folder.value }
function leave(): void {
  stopPane()
  void change({ guided: true })
  if (state.overlay === 'setup') state.overlay = null
}
/** Claude Code looks at itself, in a chat of its own. */
function check(): void {
  const root = folder.value
  leave()
  dispatch(root, { prompt: '/doctor', name: 'Setup check', model: '', effort: '', permissionMode: '' })
}
const on = (e: Event): boolean => (e.target as HTMLInputElement).checked
</script>

<template>
  <dialog ref="dialog" class="setup" aria-label="Set up Claudus" :closedby="first ? 'none' : 'closerequest'" @close="leave">
    <header :class="{ mac }"><img :src="logo" alt="" /><strong>Set up Claudus</strong><button class="btn quiet" @click="leave">{{ first ? 'Skip setup' : 'Close' }}</button></header>
    <div class="body">
      <ol><li v-for="(s, i) in STEPS" :key="s.id"><button :aria-current="i === at ? 'step' : undefined" :class="{ on: i === at }" @click="go(i)"><span class="n"><Icon v-if="i < at" name="check" /><template v-else>{{ i + 1 }}</template></span>{{ s.name }}</button></li></ol>

      <section class="page">
        <div class="scroll">
          <template v-if="step === 'claude'">
            <h2 ref="title" tabindex="-1">{{ first ? 'Welcome to Claudus' : 'Claude Code' }}</h2>
            <p class="dim">Claudus shows what Claude Code does, so you can follow it, check it and answer it. It works with the Claude Code on this computer and with your own Claude account.</p>
            <div class="row">
              <span class="mark" :class="{ ok: installed }"><Icon :name="installed ? 'check' : 'terminal'" /></span>
              <div class="grow"><strong>Claude Code</strong><p class="dim" role="status">{{ installed ? `Version ${versionOf('claude')} is on this computer.` : looking ? 'Looking for it…' : 'It is not on this computer yet. Anthropic makes it, and this is their own installer.' }}</p>
                <p v-if="!installed && !looking" class="line"><code class="mono">{{ command }}</code><button class="icon-btn" title="Copy the command" aria-label="Copy the command" @click="copy"><Icon name="copy" /></button></p>
              </div>
              <template v-if="!installed && !looking"><button class="btn" @click="look">Look again</button><button class="btn primary" :disabled="running('install')" @click="install">{{ running('install') ? 'Installing…' : 'Install it' }}</button></template>
            </div>
            <div class="row">
              <span class="mark" :class="{ ok: signedIn }"><Icon :name="signedIn ? 'check' : 'user'" /></span>
              <div class="grow"><strong>Your Claude account</strong><p class="dim" role="status">{{ signedIn ? (external ? `Claude comes from ${account?.provider || 'your organization'}.` : `Signed in as ${[account?.email, planName].filter(Boolean).join(', ')}.`) : !installed ? 'Comes after Claude Code.' : running('login') ? 'Go on in your browser. If it did not open, use the link below.' : 'You sign in with Claude Code itself, in your browser. Claudus never sees your password.' }}</p></div>
              <template v-if="installed && !signedIn && !looking"><button class="btn" @click="enter(true)">Use an API account</button><button class="btn primary" @click="enter()">Sign in with Claude</button></template>
            </div>
            <div v-if="!looking && !versionOf('git')" class="row">
              <span class="mark"><Icon name="branch" /></span>
              <div class="grow"><strong>Git</strong><p class="dim">{{ git.about }}. It is not on this computer yet.</p></div><button class="btn" @click="open(git.get)">Download page</button>
            </div>
            <template v-if="pane">
              <p v-if="failed || lost" class="bad" role="alert">{{ lost ? 'The installer finished, but Claude Code was not found.' : pane.req.kind === 'install' ? 'The installer stopped. The reason is below.' : 'The sign-in was not finished.' }} <button class="link" @click="open('https://code.claude.com/docs/en/troubleshoot-install')">What can help</button></p>
              <div class="term"><TerminalView :key="pane.id" :pane="pane" visible /></div>
            </template>
          </template>

          <template v-else-if="step === 'look'">
            <h2 ref="title" tabindex="-1">How should it look?</h2>
            <p class="dim">You see each one right away, and can change it later.</p>
            <ThemePicker />
            <div class="row">
              <div class="grow"><strong>Text size</strong><p class="dim">For conversations, code and terminals. {{ settings.codeSize }} px.</p></div>
              <button class="btn" aria-label="Smaller text" :disabled="settings.codeSize <= CODE_SIZES.min" @click="resizeCode(-1)">A−</button><button class="btn" aria-label="Larger text" :disabled="settings.codeSize >= CODE_SIZES.max" @click="resizeCode(1)">A+</button>
            </div>
            <p class="sample" :style="{ fontSize: `${settings.codeSize}px` }">Claude changed <code class="mono">src/price.ts</code> and ran the tests. All 24 pass.</p>
          </template>

          <template v-else-if="step === 'files'">
            <h2 ref="title" tabindex="-1">Where should files open?</h2>
            <p class="dim">When you open a file or a change, it goes here. The button at the right of the tabs changes it at any time.</p>
            <PlacePicker big />
          </template>

          <template v-else-if="step === 'browser'">
            <h2 ref="title" tabindex="-1">Which browser should links open in?</h2>
            <p class="dim">When you click a link in an answer or in a terminal, it opens there. You can change this later in the settings.</p>
            <BrowserPicker />
          </template>

          <template v-else-if="step === 'chats'">
            <h2 ref="title" tabindex="-1">How do you want to work with Claude?</h2>
            <h3 id="see">What a chat shows</h3>
            <div class="list" role="radiogroup" aria-labelledby="see"><button v-for="d in DETAIL" :key="d.key" role="radio" :aria-checked="settings.detail === d.key" @click="change({ detail: d.key })"><i /><strong>{{ d.name }}</strong><span class="dim">{{ d.about }}</span></button></div>
            <h3 id="ask">When a new chat asks you first</h3>
            <div class="list" role="radiogroup" aria-labelledby="ask"><button v-for="m in MODES" :key="m.key" role="radio" :aria-checked="settings.permissionMode === m.key" @click="change({ permissionMode: m.key })"><i /><strong>{{ m.name }}</strong><span class="dim">{{ m.about }}.</span></button></div>
            <label class="row"><span class="grow"><strong>Notify me</strong><span class="dim">When an agent needs an answer, has finished or failed, and Claudus is in the background.</span></span><input type="checkbox" class="switch" role="switch" :checked="settings.notify" @change="change({ notify: on($event), finished: on($event) })" /></label>
            <label class="row"><span class="grow"><strong>Remind me to take a break</strong><span class="dim">After {{ settings.breaks || USUAL }} minutes at the screen, with something to do that fits the time of the day.</span></span><input type="checkbox" class="switch" role="switch" :checked="!!settings.breaks" @change="change({ breaks: on($event) ? USUAL : 0 })" /></label>
            <label class="row"><span class="grow"><strong>Remote control</strong><span class="dim">{{ REMOTE }}</span></span><input type="checkbox" class="switch" role="switch" :checked="settings.remote" @change="change({ remote: on($event) })" /></label>
          </template>

          <template v-else-if="step === 'videos'">
            <h2 ref="title" tabindex="-1">Will you show Claude videos?</h2>
            <p class="dim">For example a recording of a bug, in which you explain what is wrong. Claude can't watch videos, so Claudus sends it pictures of the moments where something changes. It can also write down what is said.</p>
            <SpeechPicker />
          </template>

          <template v-else-if="step === 'tools'">
            <h2 ref="title" tabindex="-1">Give Claude more to work with</h2>
            <p class="dim">All of them were looked at before they got in this list. They work in every chat you start from now on, and you can remove them under Extensions. Gmail, Stripe and other services connect there too, with one click.</p>
            <p v-if="!installed" class="bad">These need Claude Code. <button class="link" @click="go(0)">Install it first</button></p>
            <ul class="tools">
              <li v-for="c in tools" :key="c.id" class="row">
                <div class="grow"><strong>{{ c.name }}</strong> <span v-if="FIRST.includes(c.id)" class="tag">Good to start with</span><p class="dim">{{ c.about }}</p>
                  <p v-if="got(c.id)?.from || onlyHere(c.id)" class="from">{{ got(c.id)?.from || 'This project has it already. Add it to have it in all of them' }}.</p>
                  <p v-if="c.server && 'url' in c.server" class="dim">{{ c.sends }}</p>
                  <p v-for="n in lacks(c)" :key="n" class="bad">Needs {{ partOf(n).name }}{{ versionOf(n) && ' in a newer version' }}. <button class="link" @click="open(partOf(n).get)">Download page</button></p>
                </div>
                <span v-if="got(c.id)" class="got"><Icon name="check" />{{ got(c.id)!.label }}</span>
                <button v-else class="btn" :aria-label="`Add ${c.name}`" :disabled="!installed || !!adding" @click="add(c)">{{ adding === c.id ? 'Adding…' : 'Add' }}</button>
              </li>
            </ul>
          </template>

          <template v-else>
            <h2 ref="title" tabindex="-1">Open your project</h2>
            <p class="dim">The folder Claude should work in. You can open more at any time.</p>
            <div class="row">
              <span class="mark" :class="{ ok: folder }"><Icon :name="folder ? 'check' : 'files'" /></span>
              <div class="grow"><strong class="ellipsis">{{ folder ? folderName(folder) : 'No folder yet' }}</strong><p v-if="folder" class="dim ellipsis" :title="folder">{{ folder }}</p></div>
              <button class="btn" :class="{ primary: !folder }" @click="choose">{{ folder ? 'Open another' : 'Open folder' }}</button>
            </div>
            <div class="check">
              <h3>Shall Claude check how you use it?</h3>
              <p>It runs <code class="mono">/doctor</code> in a new chat. Claude Code then looks at its installation, your settings, extensions and instructions (CLAUDE.md), and says what you could do better. It asks before it changes anything.</p>
              <p class="dim">It takes a few minutes and uses a little of your plan. You can start it later too, under Tune up.<br />In a folder that is new to Claude Code, it first asks whether you trust it.</p>
              <p v-if="!signedIn" class="bad">This needs Claude Code and your sign-in. <button class="link" @click="go(0)">Go back to that</button></p>
              <p v-else-if="!folder" class="bad">Open a folder first. The check starts there.</p>
            </div>
          </template>
        </div>

        <footer>
          <button v-if="at" class="btn quiet" @click="go(at - 1)">Back</button>
          <!-- In a small window, the list of models ends below what can be seen. -->
          <span class="grow dim model"><template v-if="speech.loading">Getting the language model, {{ Math.floor(speech.loading.share * 100) }}%</template><template v-else-if="step === 'videos' && settings.speech === 'on' && speech.able && !isThere(chosen)">The language model is not here yet. <button class="link" @click="getModel(chosen)">Download {{ megabytes(speechModel(chosen).size) }}</button></template></span>
          <button v-if="at < STEPS.length - 1" class="btn" :class="{ primary: step !== 'claude' || signedIn }" @click="go(at + 1)">{{ step === 'claude' && !signedIn && !looking ? 'Do this later' : 'Next' }}</button>
          <template v-else><button class="btn" @click="leave">{{ first ? 'Start without the check' : 'Done' }}</button><button class="btn primary" :disabled="!signedIn || !folder" @click="check">Check my setup</button></template>
        </footer>
      </section>
    </div>
  </dialog>
</template>

<style scoped>
.setup { width: 100vw; height: 100vh; max-width: none; max-height: none; margin: 0; border: 0; border-radius: 0; background: var(--window); }
.setup[open] { display: flex; flex-direction: column; }
header { display: flex; align-items: center; gap: 9px; flex: none; height: 44px; padding: 0 10px 0 14px; -webkit-app-region: drag; }
header.mac { padding-left: 84px; }
header img { width: 20px; height: 20px; }
header strong { flex: 1; }
header button { -webkit-app-region: no-drag; }
strong, h3 { font-weight: 600; color: var(--strong); }
.body { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; gap: 28px; padding: 8px 24px 30px; }
/* Always the same size, so the buttons stay where they are. */
ol, .page { height: min(700px, 100%); }
ol { flex: none; width: 170px; padding-top: 16px; }
ol button { display: flex; align-items: center; gap: 10px; width: 100%; height: 34px; padding: 0 10px; border-radius: 8px; color: var(--dim); }
ol button:hover { background: var(--hover); }
ol .on { color: var(--strong); font-weight: 500; background: var(--hover); }
.n { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--control); font-size: 11px; font-variant-numeric: tabular-nums; }
.n svg { width: 12px; color: var(--green); }
.on .n { background: var(--accent); color: var(--on-accent); }
.page { display: flex; flex-direction: column; flex: 0 1 720px; min-width: 0; border-radius: 14px; background: var(--panel); border: 1px solid var(--line); }
.scroll { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; padding: 26px 28px 16px; }
.scroll > * { flex: none; }
h2 { font-size: 20px; font-weight: 600; color: var(--strong); outline: none; }
h2 + p { margin: -6px 0 4px; max-width: 560px; }
h3 { margin-top: 6px; }
.grow { flex: 1; min-width: 0; }
.row { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border: 1px solid var(--line); border-radius: 11px; }
.row span.grow { display: grid; }
.mark { display: grid; place-items: center; flex: none; align-self: flex-start; width: 30px; height: 30px; border-radius: 50%; background: var(--control); color: var(--dim); }
.mark.ok { background: color-mix(in srgb, var(--panel) 80%, var(--green)); color: var(--green); }
.line { display: flex; align-items: center; gap: 4px; margin-top: 6px; }
.line code { padding: 5px 9px; border-radius: 6px; background: var(--window); font-size: 12px; overflow-wrap: anywhere; user-select: text; }
.term { position: relative; height: 220px; border-radius: 11px; overflow: hidden; border: 1px solid var(--line); }
.bad { color: var(--needs); }
.link { color: var(--accent); }
.sample { padding: 14px 16px; border-radius: 11px; background: var(--raised); line-height: 1.5; }
.sample code { color: var(--accent); }
.list { border: 1px solid var(--line); border-radius: 11px; overflow: hidden; }
.list button { display: grid; grid-template-columns: 14px 104px 1fr; align-items: baseline; gap: 10px; width: 100%; padding: 8px 14px; }
.list button + button { border-top: 1px solid var(--line); }
.list button:hover { background: var(--hover); }
.list i { align-self: center; width: 14px; height: 14px; border-radius: 50%; border: 1.5px solid var(--dim); }
.list [aria-checked='true'] i { border: 4.5px solid var(--accent); }
.tools { display: grid; gap: 8px; }
.tag { margin-left: 6px; padding: 1px 6px; border-radius: 5px; font-size: 11px; color: var(--green); background: color-mix(in srgb, var(--panel) 84%, var(--green)); }
.from { color: var(--green); }
.got { display: inline-flex; align-items: center; gap: 4px; color: var(--green); }
.check { display: grid; gap: 8px; margin-top: 6px; padding: 16px 18px; border-radius: 11px; background: var(--raised); }
.check h3 { margin: 0; font-size: 15px; }
footer { display: flex; align-items: center; gap: 8px; flex: none; padding: 14px 20px 16px; border-top: 1px solid var(--line); }
footer .btn { height: 32px; padding: 0 16px; }
.model { text-align: right; padding-right: 8px; font-variant-numeric: tabular-nums; }
</style>
