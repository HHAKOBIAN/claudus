<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue'
import { isHard, languageName, LANGUAGES, megabytes, speechModel, SPEECH_MODELS, usualLanguages, type SpeechUse } from '../../../shared/speech'
import { change, settings } from '../settings'
import { advised, chosen, getModel, isThere, lookAgain, speech } from '../speech'

/** Whether Claude learns what is said in videos, in which languages, and with which model. In the setup guide, the settings and the chat. */
const USES: { key: SpeechUse; name: string; about: string }[] = [
  { key: 'on', name: 'Yes, with what is said', about: 'Claude gets pictures from the video, and the spoken words as text.' },
  { key: 'off', name: 'Yes, only the pictures', about: 'The sound is left out.' },
  { key: 'ask', name: 'Not now', about: 'Claudus asks again when you add a video with sound.' }
]
function use(speech: SpeechUse): void {
  // Something to start with. Most people speak the language their computer is set to.
  void change({ speech, ...(speech === 'on' && !settings.languages.length ? { languages: usualLanguages(navigator.languages) } : {}) })
}
const others = computed(() => LANGUAGES.filter((l) => !settings.languages.includes(l.code)))
function add(e: Event): void {
  const box = e.target as HTMLSelectElement
  if (box.value) void change({ languages: [...settings.languages, box.value] })
  box.value = ''
}
const drop = (code: string): void => void change({ languages: settings.languages.filter((l) => l !== code) })
const hard = computed(() => settings.languages.filter(isHard).map(languageName).join(' and '))

const model = computed(() => speechModel(chosen.value))
const here = computed(() => speech.value.there.find((t) => t.id === chosen.value))
const loading = computed(() => speech.value.loading)
const coming = computed(() => loading.value?.id === chosen.value)
/** The advice is followed by itself, also when the languages change later. */
const choose = (id: (typeof SPEECH_MODELS)[number]['id']): void => void change({ speechModel: id === advised.value ? '' : id })
const stop = (): void => void window.api.speechCancel()
const remove = (): void => void window.api.speechRemove(chosen.value)
lookAgain()
addEventListener('focus', lookAgain)
onBeforeUnmount(() => removeEventListener('focus', lookAgain))
</script>

<template>
  <div class="speech">
    <div class="list" role="radiogroup" aria-label="Videos for Claude">
      <button v-for="u in USES" :key="u.key" type="button" role="radio" :aria-checked="settings.speech === u.key" :disabled="u.key === 'on' && !speech.able" @click="use(u.key)"><i /><strong>{{ u.name }}</strong><span class="dim">{{ u.about }}</span></button>
    </div>
    <p v-if="!speech.able" class="dim">This copy of Claudus was built without the program that writes down speech.</p>
    <template v-else-if="settings.speech === 'on'">
      <h3>Which languages are spoken in your videos?</h3>
      <div class="chips">
        <span v-for="l in settings.languages" :key="l" class="chip">{{ languageName(l) }}<button type="button" :aria-label="`Remove ${languageName(l)}`" @click="drop(l)">×</button></span>
        <select aria-label="Add a language" @change="add"><option value="">{{ settings.languages.length ? 'Add a language…' : 'Choose a language…' }}</option><option v-for="l in others" :key="l.code" :value="l.code">{{ l.name }}</option></select>
      </div>
      <p class="dim">{{ settings.languages.length === 1 ? 'Add all that you use, or else others are written down wrong.' : settings.languages.length ? 'Whisper finds out which one it is, for each video.' : 'Without one, Whisper has to guess, and can be wrong about short videos.' }}</p>
      <p v-if="hard" class="note">Whisper often gets {{ hard }} wrong, also with the largest model. Claude is told so, and you can read the text before you send it.</p>

      <h3 id="speech-model">Language model</h3>
      <div class="list" role="radiogroup" aria-labelledby="speech-model">
        <button v-for="m in SPEECH_MODELS" :key="m.id" type="button" role="radio" :aria-checked="chosen === m.id" @click="choose(m.id)"><i /><strong>{{ m.name }}</strong><span class="dim">{{ m.about }} <span v-if="advised === m.id" class="tag">Fits your languages</span></span><span class="size dim">{{ isThere(m.id) ? 'On this computer' : megabytes(m.size) }}</span></button>
      </div>
      <div class="state" role="status">
        <template v-if="coming"><span class="grow"><strong>Getting it, {{ Math.floor(loading!.share * 100) }}%</strong><span class="bar"><span :style="{ width: `${loading!.share * 100}%` }" /></span><span class="dim">You can go on meanwhile.</span></span><button type="button" class="btn" @click="stop">Stop</button></template>
        <template v-else-if="here"><span class="grow"><strong class="ok">Ready</strong><span class="dim path">{{ here.own ? `It takes ${megabytes(model.size)} on this computer.` : `You have it already, so nothing has to be downloaded: ${here.path}` }}</span></span><button v-if="here.own" type="button" class="btn" @click="remove">Remove it</button></template>
        <template v-else><span class="grow"><strong>It has to be downloaded once</strong><span class="dim">{{ megabytes(model.size) }} from huggingface.co. After that it works without the internet.</span><span v-if="speech.error" class="bad" role="alert">{{ speech.error }}</span></span><button type="button" class="btn primary" :disabled="!!loading" @click="getModel(chosen)">{{ speech.error ? 'Try again' : 'Download' }}</button></template>
      </div>
      <p v-if="!speech.quick && chosen !== 'small'" class="dim">On this computer, this model can need longer for a video than the video lasts. You can write your message meanwhile.</p>
      <p class="dim">Whisper is free, made by OpenAI, and runs on this computer. The sound stays here. Only the text goes to Claude, together with the pictures.</p>
    </template>
  </div>
</template>

<style scoped>
.speech { display: grid; gap: 8px; }
h3 { margin: 8px 0 0; font-weight: 600; color: var(--strong); }
strong { font-weight: 600; color: var(--strong); }
.list { border: 1px solid var(--line); border-radius: 11px; overflow: hidden; }
.list button { display: grid; grid-template-columns: 14px 150px 1fr auto; align-items: baseline; gap: 10px; width: 100%; padding: 8px 14px; text-align: left; }
.list button + button { border-top: 1px solid var(--line); }
.list button:hover:not(:disabled) { background: var(--hover); }
.list button:disabled { opacity: .5; }
i { align-self: start; margin-top: 3px; width: 14px; height: 14px; border-radius: 50%; border: 1.5px solid var(--dim); }
[aria-checked='true'] i { border: 4.5px solid var(--accent); }
.size { white-space: nowrap; font-variant-numeric: tabular-nums; }
.tag { padding: 1px 7px; border-radius: 5px; font-size: 11px; white-space: nowrap; color: var(--green); background: color-mix(in srgb, var(--panel) 84%, var(--green)); }
.chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.chip { display: inline-flex; align-items: center; height: 28px; padding-left: 11px; border-radius: 14px; background: var(--active); color: var(--strong); }
.chip button { display: grid; place-items: center; width: 28px; height: 28px; color: var(--dim); font-size: 15px; }
.chip button:hover { color: var(--strong); }
select { width: auto; height: 30px; padding-top: 0; padding-bottom: 0; }
.note { color: var(--needs); }
.state { display: flex; align-items: center; gap: 14px; padding: 11px 14px; border-radius: 11px; border: 1px solid var(--line); }
.grow { flex: 1; min-width: 0; display: grid; gap: 3px; }
.path { overflow-wrap: anywhere; }
.ok { color: var(--green); }
.bad { color: var(--red); }
.bar { height: 5px; border-radius: 3px; background: var(--control); overflow: hidden; }
.bar span { display: block; height: 100%; border-radius: 3px; background: var(--accent); transition: width .25s; }
</style>
