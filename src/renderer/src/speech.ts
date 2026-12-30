import { computed, ref } from 'vue'
import { adviseModel, NO_SPEECH, SPEECH_MODELS, type Speech, type SpeechModelId } from '../../shared/speech'
import { ROOM, written, type Said } from '../../shared/video'
import { settings } from './settings'
import { hasSound, readSound } from './sound'
import { fail, toast } from './store'

/** Writing down what is said in videos. The program for it comes with Claudus, the language model once the person wants it. */
export const speech = ref<Speech>(NO_SPEECH)
export const isThere = (id: SpeechModelId): boolean => speech.value.there.some((t) => t.id === id)
/** The one that suits the languages. A more exact one that is here already does too, and needs no download. */
export const advised = computed<SpeechModelId>(() => {
  const best = adviseModel(settings.languages, speech.value.quick)
  const ids = SPEECH_MODELS.map((m) => m.id)
  return isThere(best) ? best : (ids.slice(ids.indexOf(best)).find(isThere) ?? best)
})
export const chosen = computed<SpeechModelId>(() => settings.speechModel || advised.value)
/** While the chosen one is not here yet, another one is better than none. */
const using = computed(() => (isThere(chosen.value) ? chosen.value : speech.value.there.at(-1)?.id))
export const ready = computed(() => speech.value.able && settings.speech === 'on' && !!using.value)

const came = (s: Speech): void => {
  const got = speech.value.loading
  speech.value = s
  if (got && !s.loading && !s.error && isThere(got.id)) toast('The language model is here. Claudus can now write down what is said in your videos.')
}
export function startSpeech(): void {
  void window.api.speech().then((s) => (speech.value = s), () => {})
  window.api.onSpeech(came)
}
/** Someone may have removed or added one outside of Claudus. */
export const lookAgain = (): void => void window.api.speech().then((s) => (speech.value = s), () => {})
export const getModel = (id: SpeechModelId): void => void window.api.speechGet(id).catch(fail)

const progress = new Map<string, (share: number) => void>()
window.api.onHeard((job, share) => progress.get(job)?.(0.15 + 0.85 * share))

/** What is said in a video. When that does not work, its pictures are still worth sending. share: from 0 to 1. */
export async function hear(name: string, file: File, share: (n: number) => void, stopped: () => boolean): Promise<Said> {
  if (!(await hasSound(file))) return 'none'
  const model = using.value
  if (!ready.value || !model || stopped()) return 'off'
  try {
    const sound = await readSound(file, (n) => share(0.15 * n), stopped)
    if (stopped()) return 'off'
    if (!sound) {
      toast(`Claudus can’t read the sound of ${file.name}, so Claude only gets the pictures.`)
      return 'off'
    }
    if (sound.silent) return 'quiet'
    progress.set(name, share)
    const heard = await window.api.listen(name, sound.data, model, [...settings.languages])
    if (!heard || stopped()) return 'off'
    if (!heard.lines.length) return 'quiet'
    const text = written(heard.lines)
    return { ...heard, cut: sound.cut, ...(text.length > ROOM ? { file: await window.api.keepText(text) } : {}) }
  } catch (e) {
    fail(e)
    return 'off'
  } finally {
    progress.delete(name)
  }
}
