// The call mode and the Listen and Done press (item 350): what the screen shows of them, and the press itself for the call that is
// running. Kept out of the call store so that store stays small; the call store only binds and unbinds it.
import { create } from 'zustand'
import type { ChatVoiceConnection } from './chat-voice-connection'
import { saveVoiceSettings } from './chat-voice-memory'
import { isChatVoiceMode, microphoneOpen, type ChatVoiceMode } from './chat-voice-mic'
import { askOnlyYou, forgetOnlyYou, useOnlyYouStore } from './chat-voice-own-voice'
import { forgetVoiceModel } from './chat-voice-voice-model'
import { createTalk, type Talk, type TalkLostReason } from './chat-voice-talk'

export type ChatVoiceTalkState = {
  /** The mode the service last said the call is in. Every new call starts in Normal. */
  mode: ChatVoiceMode
  /** The service has named its mode at least once, so it can switch modes and run a Listen turn. An older one cannot: no switch is shown. */
  modeKnown: boolean
  /** A Listen turn is open (from Listen to Done). */
  listening: boolean
  /** Why the last turn ended without being sent (a lost touch, a hidden page, a change of mode, ...), until the next one. */
  talkNote: TalkLostReason | null
}

export const useChatVoiceTalkStore = create<ChatVoiceTalkState>(() => ({
  mode: 'normal',
  modeKnown: false,
  listening: false,
  talkNote: null
}))

/** A request for a mode is waited for this long; after that the service's last word is followed again. */
const ANSWER_MS = 4000
const NOTE_MS = 8000

let call: ChatVoiceConnection | null = null
/** What the call store says: the mute switch, and whether the service hears words right now (its own voice detection). */
type CallView = () => { muted: boolean; panel: { status: string } | null }
let view: CallView = () => ({ muted: false, panel: null })
let talk: Talk | null = null
let unwatch: (() => void) | null = null
/** A turn needs the microphone, from Listen until the tail after Done has passed. Not the same thing as the microphone being closed. */
let turnOpen = false
/** The voice sample is being recorded: the call does not hear the reading. */
let held = false
/** The mode the owner asked for and the service has not yet confirmed. */
let awaiting: ChatVoiceMode | null = null
let awaitTimer: ReturnType<typeof setTimeout> | null = null
let noteTimer: ReturnType<typeof setTimeout> | null = null
/** The service named a mode before the call was bound here. */
let early: ChatVoiceMode | null = null

/** The page going away or out of sight ends a press: the microphone is never left open behind the owner's back. */
function watchPage(): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {}
  }
  const hidden = () => {
    if (document.visibilityState === 'hidden') {
      cancelTalk('hidden')
    }
  }
  const leaving = () => cancelTalk('hidden')
  document.addEventListener('visibilitychange', hidden)
  window.addEventListener('pagehide', leaving)
  return () => {
    document.removeEventListener('visibilitychange', hidden)
    window.removeEventListener('pagehide', leaving)
  }
}

/** The microphone follows the mode, the open turn and the mute switch, in that one place. */
export function syncMicrophone(): void {
  call?.setOpen(
    !held &&
      microphoneOpen({
        mode: useChatVoiceTalkStore.getState().mode,
        turnOpen,
        muted: view().muted
      })
  )
}

/** While the voice sample is recorded the call's microphone is closed, and an open turn is dropped. */
export function holdMicrophone(on: boolean): void {
  if (on) {
    cancelTalk()
  }
  held = on
  syncMicrophone()
}

/** The sound of the call's own microphone, for the voice sample. Null outside a call. */
export const sampleMicrophone = (): ReturnType<ChatVoiceConnection['sampleMicrophone']> | null =>
  call?.sampleMicrophone() ?? null

/** A call has started, in Normal. Its press is wired to its tones and its messages to the service; the microphone follows the policy. */
export function bindTalk(next: ChatVoiceConnection | null, state: CallView): void {
  // What the service said before this call was bound is kept across the reset.
  const said = early
  const onlyYou = useOnlyYouStore.getState()
  unbindTalk()
  early = said
  useOnlyYouStore.setState(onlyYou)
  useChatVoiceTalkStore.setState({
    mode: 'normal',
    modeKnown: false,
    listening: false,
    talkNote: null
  })
  if (!next) {
    return
  }
  call = next
  view = state
  talk = createTalk({
    mic: (open) => {
      turnOpen = open
      syncMicrophone()
    },
    tone: (kind) => next.tone(kind),
    tell: (message) => next.send(message, {}),
    changed: ({ listening, note }) => {
      useChatVoiceTalkStore.setState({ listening, talkNote: note })
      if (note) {
        showNote()
      }
    },
    now: () => Date.now(),
    later: (run, ms) => setTimeout(run, ms),
    clear: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>)
  })
  unwatch = watchPage()
  syncMicrophone()
  if (early) {
    const mode = early
    early = null
    followMode(mode)
  }
}

/** The call is over: nothing is sent, and the next call starts in Normal. */
export function unbindTalk(): void {
  unwatch?.()
  unwatch = null
  talk?.dispose()
  talk = null
  call = null
  turnOpen = held = false
  forgetOnlyYou()
  forgetVoiceModel()
  awaiting = null
  early = null
  for (const timer of [awaitTimer, noteTimer]) {
    if (timer) {
      clearTimeout(timer)
    }
  }
  awaitTimer = noteTimer = null
  useChatVoiceTalkStore.setState({
    mode: 'normal',
    modeKnown: false,
    listening: false,
    talkNote: null
  })
}

/** A note about the last turn goes away by itself, so Normal does not carry an old one until the next Listen. */
function showNote(): void {
  if (noteTimer) {
    clearTimeout(noteTimer)
  }
  noteTimer = setTimeout(() => {
    noteTimer = null
    useChatVoiceTalkStore.setState({ talkNote: null })
  }, NOTE_MS)
}

/** Whether Listen can be pressed: the service takes the press, and in Normal a muted microphone would send nothing. */
function ready(): boolean {
  const state = useChatVoiceTalkStore.getState()
  return call !== null && state.modeKnown && (state.mode === 'listen-done' || !view().muted)
}

export const talkDown = (): void => (ready() ? talk?.down() : undefined)
export const talkUp = (): void => talk?.up()
export const talkLost = (): void => talk?.lostPointer()
export const talkTap = (): void => (ready() ? talk?.tap() : undefined)
/** Drops what was said (the owner's Cancel, a lost touch, a hidden page, a move, a pause, a change of mode): nothing is sent. */
export function cancelTalk(reason: TalkLostReason | null = null): void {
  talk?.cancel(reason)
}

function applyMode(to: ChatVoiceMode): void {
  const state = useChatVoiceTalkStore.getState()
  if (to === state.mode) {
    return
  }
  const speaking = view().panel?.status === 'listening'
  const open = turnOpen || state.listening
  // A turn that is open ends first, in the mode it began in: what was said is dropped and the service is told.
  talk?.cancel('mode')
  if (!open && speaking && state.mode === 'normal') {
    // Words being said in Normal are not sent by themselves either; the screen says so.
    useChatVoiceTalkStore.setState({ talkNote: 'mode' })
    showNote()
  }
  useChatVoiceTalkStore.setState({ mode: to })
  syncMicrophone()
}

/** The owner asks for a mode. The service holds the truth: its next word on the mode is followed. */
export function switchMode(to: ChatVoiceMode): void {
  const state = useChatVoiceTalkStore.getState()
  if (!call || !state.modeKnown || to === state.mode) {
    return
  }
  applyMode(to)
  awaiting = to
  if (awaitTimer) {
    clearTimeout(awaitTimer)
  }
  awaitTimer = setTimeout(() => {
    awaitTimer = null
    awaiting = null
  }, ANSWER_MS)
  call.send('mode', { mode: to })
}

/** The service says a turn opened or closed ({type:"turn"}): the screen follows it, whoever opened it. */
export function followTurn(data: Record<string, unknown>): void {
  if (typeof data.open !== 'boolean') {
    return
  }
  const ended = data.ended === 'done' || data.ended === 'cancel' ? data.ended : null
  talk?.remote(data.open, data.by === 'voice' ? 'voice' : 'button', ended)
}

/** The service says which mode the call is in (after every change, and once the call connects): its last word is followed. */
export function followMode(to: unknown): void {
  if (!isChatVoiceMode(to)) {
    return
  }
  if (!call) {
    early = to
    return
  }
  useChatVoiceTalkStore.setState({ modeKnown: true })
  if (awaiting) {
    if (to !== awaiting) {
      // The answer to an earlier request, while a newer one is still on its way.
      return
    }
    awaiting = null
  }
  applyMode(to)
}

/** Moving the talk to a listed chat by tap: the words being said belong to the chat they began in, so the press ends. */
export function goTo(connection: ChatVoiceConnection | null, key: string): void {
  cancelTalk('moved')
  connection?.send('go', { key })
}

/** The noisy place on or off: remembered, and told to the call that is running when the service can change it live. */
export function changeNoisy(
  connection: ChatVoiceConnection | null,
  on: boolean,
  now: { settings: Record<string, string>; callSettings: Record<string, string> }
): { settings: Record<string, string>; callSettings: Record<string, string> } {
  const settings = withNoisy(now.settings, on)
  saveVoiceSettings(settings)
  if (!connection) {
    return { settings, callSettings: now.callSettings }
  }
  connection.setNoisy(on)
  connection.send('noisy', { on })
  return { settings, callSettings: withNoisy(now.callSettings, on) }
}

/** Only your words on or off: remembered, and told to the call that is running. */
export function changeOnlyYou(
  connection: ChatVoiceConnection | null,
  on: boolean,
  now: { settings: Record<string, string>; callSettings: Record<string, string> }
): { settings: Record<string, string>; callSettings: Record<string, string> } {
  const settings = withSetting(now.settings, 'ownVoice', on)
  saveVoiceSettings(settings)
  if (connection) {
    askOnlyYou(on)
    connection.send('only_your_words', { on })
  }
  return { settings, callSettings: withSetting(now.callSettings, 'ownVoice', on) }
}

/** The saved choices with the noisy place on or off (only a choice that differs from the default is kept). */
export const withNoisy = (settings: Record<string, string>, on: boolean): Record<string, string> =>
  withSetting(settings, 'noisy', on)

function withSetting(
  settings: Record<string, string>,
  id: string,
  on: boolean
): Record<string, string> {
  const next = { ...settings }
  if (on) {
    next[id] = 'on'
  } else {
    delete next[id]
  }
  return next
}
