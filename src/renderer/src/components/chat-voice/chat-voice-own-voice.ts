// "Only your words" (items 350 and 355): what the voice service says about it during a call, and the calls the recording page makes.
// It only filters what is heard. It is never proof of who is speaking and never approves anything.
import { create } from 'zustand'
import { CHAT_VOICE_BASE } from './chat-voice-service'

export type OnlyYou = {
  /** The service of this call can do it. An older one, or one without the models, says nothing: no switch is shown. */
  known: boolean
  on: boolean
  /** Why it is not on although it was asked for: a plain word, never a stack. */
  why: string
  /** The switch was tapped and the service has not answered yet: what was asked for. */
  asked: boolean | null
  /** The recording page is open, because there is no sample yet. */
  recording: boolean
  /** The last turn: nothing of the owner was in it, so nothing was sent. */
  nobody: boolean
  /** The last turn: the owner spoke, but (part of) it gave no words. */
  unread: boolean
  /** The last turn: the sound could not be cleaned, so everyone was heard. */
  failed: boolean
}

const nothing = { nobody: false, unread: false, failed: false }
const start: OnlyYou = {
  known: false,
  on: false,
  why: '',
  asked: null,
  recording: false,
  ...nothing
}

export const useOnlyYouStore = create<OnlyYou>(() => start)

/** The call is over: the next one says for itself what it can do. */
export const forgetOnlyYou = (): void => useOnlyYouStore.setState(start)

export const askOnlyYou = (on: boolean): void => useOnlyYouStore.setState({ asked: on, ...nothing })

export const openOnlyYouRecording = (): void => useOnlyYouStore.setState({ recording: true })

export const closeOnlyYouRecording = (): void => useOnlyYouStore.setState({ recording: false })

/** A message of the call (type "own_words"): whether it is on, or how the last turn went. Returns whether this was one. */
export function takeOwnVoiceMessage(data: Record<string, unknown>): boolean {
  if (data.type !== 'own_words') {
    return false
  }
  if (typeof data.state !== 'string') {
    useOnlyYouStore.setState({
      nobody: data.heard === 0,
      unread: Number(data.unread) > 0,
      failed: data.failed === true
    })
    return true
  }
  const on = data.state === 'on'
  const why = typeof data.why === 'string' ? data.why.slice(0, 40) : ''
  useOnlyYouStore.setState((now) => ({
    known: true,
    on,
    why,
    asked: null,
    // Asked for by a tap and nothing recorded yet: the recording comes first.
    recording: now.recording || (now.asked === true && why === 'no_sample'),
    ...nothing
  }))
  return true
}

export type OwnVoiceStatus = {
  available: boolean
  enrolled: boolean
  createdAt?: string
  needSeconds: number
}

export async function ownVoiceStatus(): Promise<OwnVoiceStatus | null> {
  try {
    const response = await fetch(`${CHAT_VOICE_BASE}/api/own-voice`, { cache: 'no-store' })
    return response.ok ? ((await response.json()) as OwnVoiceStatus) : null
  } catch {
    return null
  }
}

export type OwnVoiceEnrolResult = {
  ok: boolean
  reason?: string
  seconds?: number
}

/** 16 kHz mono 16-bit sound of the person reading. The service keeps the voice print and 3 seconds of this, on its own computer, for that microphone. */
export async function ownVoiceEnrol(
  pcm: Int16Array,
  microphone: string
): Promise<OwnVoiceEnrolResult> {
  try {
    const response = await fetch(`${CHAT_VOICE_BASE}/api/own-voice/enroll`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        ...(microphone ? { 'x-voice-microphone': microphone } : {})
      },
      body: new Blob([pcm.buffer as ArrayBuffer])
    })
    return response.ok
      ? ((await response.json()) as OwnVoiceEnrolResult)
      : { ok: false, reason: 'service' }
  } catch {
    return { ok: false, reason: 'service' }
  }
}

export async function ownVoiceDelete(): Promise<boolean> {
  try {
    const response = await fetch(`${CHAT_VOICE_BASE}/api/own-voice/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    })
    return response.ok
  } catch {
    return false
  }
}
