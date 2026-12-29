// The model that speaks for the voice (item 357): Haiku, Sonnet or Opus, by family name. The page asks; the service decides and says what
// now speaks, at the start of every call and after every change. The page always shows the family the service named last.
import { create } from 'zustand'

export type VoiceModelFamily = 'haiku' | 'sonnet' | 'opus'
export const VOICE_MODEL_FAMILIES: readonly VoiceModelFamily[] = ['haiku', 'sonnet', 'opus']

const KEY = 'orca:chat-voice:voice-model'

export type VoiceModelState = {
  /** What the service named last (or what this browser asked for before any call). */
  model: VoiceModelFamily
  /** Whether the service has said so itself in this window. Before that nothing is claimed. */
  known: boolean
  /** "next reply" (a call is going on) or "next call". */
  applies: 'next reply' | 'next call'
}

const asFamily = (value: unknown): VoiceModelFamily | null =>
  typeof value === 'string' && (VOICE_MODEL_FAMILIES as readonly string[]).includes(value)
    ? (value as VoiceModelFamily)
    : null

function wanted(): VoiceModelFamily {
  try {
    return asFamily(localStorage.getItem(KEY)) ?? 'haiku'
  } catch {
    return 'haiku'
  }
}

export const useVoiceModelStore = create<VoiceModelState>(() => ({
  model: wanted(),
  known: false,
  applies: 'next call'
}))

/** A message of the call (type "voice_model"). Returns whether this was one. */
export function takeVoiceModelMessage(data: Record<string, unknown>): boolean {
  if (data.type !== 'voice_model') {
    return false
  }
  const model = asFamily(data.model)
  if (model) {
    useVoiceModelStore.setState({
      model,
      known: true,
      applies: data.applies === 'next reply' ? 'next reply' : 'next call'
    })
  }
  return true
}

/** The owner chose a family: kept in this browser, and sent when a call is going on. The shown name changes only when the service answers. */
export function chooseVoiceModel(
  family: VoiceModelFamily,
  send: ((type: string, data: unknown) => void) | null
): void {
  try {
    localStorage.setItem(KEY, family)
  } catch {
    // A browser that keeps nothing still gets the choice for this call.
  }
  if (send) {
    send('voice_model', { model: family })
  } else {
    useVoiceModelStore.setState({ model: family, known: false, applies: 'next call' })
  }
}

/** A call has opened: say which family this browser wants, if it is not the default one. */
export function sendWantedVoiceModel(send: (type: string, data: unknown) => void): void {
  const family = wanted()
  if (family !== 'haiku') {
    send('voice_model', { model: family })
  }
}

/** The call is over: what the service said belonged to that call. */
export const forgetVoiceModel = (): void =>
  useVoiceModelStore.setState({ model: wanted(), known: false, applies: 'next call' })
