// The one call in this window. It lives here, not in the composer, so it survives changing chats.
import { create } from 'zustand'
import type { ChatVoiceChat, ChatVoiceCommand } from './chat-voice-commands'
import type { ChatVoiceBridge } from './chat-voice-bridge'
import { chatVoiceKey } from './chat-voice-key'
import { performVoiceCommand } from './chat-voice-perform'
import { CHAT_VOICE_END_GRACE_MS, closeWhenAnswered, endingAnswered } from './chat-voice-ending'
import { keepLeft, releaseLeft } from './chat-voice-left'
import { chatVoiceBridgeMode } from './chat-voice-service'
import { handleCallMessage, movedNotice } from './chat-voice-pause'
import { takeOwnVoiceMessage } from './chat-voice-own-voice'
import { watchThinking } from './chat-voice-stuck'
import { sendWantedVoiceModel, takeVoiceModelMessage } from './chat-voice-voice-model'
import type { ChatVoiceConnection } from './chat-voice-connection'
import * as press from './chat-voice-button-mode'
import type { ChatVoiceMode } from './chat-voice-mic'
import { reportOf } from './chat-voice-report'
import { endedPatch } from './in-chat/chat-voice-in-chat-history'
import { createPanelGate } from './in-chat/chat-voice-panel-gate'
import type { ChatVoiceSnapshot } from './chat-voice-snapshot'
import {
  loadMicrophoneId,
  loadVoiceHistory,
  loadVoiceSettings,
  saveMicrophoneId,
  saveVoiceSettings,
  type ChatVoicePanelData,
  type ChatVoiceTurn
} from './chat-voice-memory'

export type ChatVoicePhase = 'idle' | 'connecting' | 'live' | 'ended'

export type ChatVoiceState = {
  chat: ChatVoiceChat | null
  phase: ChatVoicePhase
  notice: string | null
  panel: ChatVoicePanelData | null
  panelOpen: boolean
  muted: boolean
  /** Paused (item 352): the voice is silent and deaf except to "resume listening" and the two hang-up commands. The service owns it; this is what it last said. */
  paused: boolean
  echoCancellation: boolean | null
  microphone: string
  startedAt: number
  /** The chat's model, as its last report named it. */
  model: string
  /** Requests and questions in the chat that wait for an answer. */
  waiting: number
  settings: Record<string, string>
  /** The choices the running call was started with. */
  callSettings: Record<string, string>
  microphoneId: string
  callMicrophoneId: string
  history: Record<string, ChatVoiceTurn[]>
  /** `again`: a call that dropped comes back as it was, paused if it was paused. A new call starts listening. */
  start(chat: ChatVoiceChat, options?: { again?: boolean }): Promise<void>
  end(): void
  /** Back to idle without telling the service (it ended the call itself, or the connection is gone). */
  finish(): void
  toggleMuted(): void
  /** Normal or Listen and Done, during the call, without reconnecting. The service's last word on it is followed. */
  setMode(mode: ChatVoiceMode): void
  /** The noisy place: remembered, and told to a call that is running when the service allows it. */
  setNoisy(on: boolean, live: boolean): void
  /** Only your words, during the call and remembered. */
  setOnlyYou(on: boolean): void
  /** The Pause and Resume buttons: the same state as saying "stop listening" and "resume listening". */
  setPaused(paused: boolean): void
  stopTalking(): void
  /** After an error: ask the service to have another go. */
  tryAgain(): void
  cancelApproval(): void
  setPanelOpen(open: boolean): void
  setSetting(id: string, value: string | null): void
  setMicrophone(id: string): void
  /** Move the talk to a listed chat by tap: the same move as saying it. */
  goToChat(key: string): void
}

export { chatVoiceKey }

let connection: ChatVoiceConnection | null = null
let bridge: ChatVoiceBridge | null = null
let generation = 0
let reporter: ((snapshot: ChatVoiceSnapshot) => void) | null = null

export function chatVoiceLevels(): { mic: number; voice: number } {
  return connection?.levels() ?? { mic: 0, voice: 0 }
}

export { CHAT_VOICE_END_GRACE_MS }

/** A message to the running call's voice service (the settings' voice model choice). */
export const sendChatVoiceMessage = (type: string, data: unknown): void =>
  connection?.send(type, data)

function hangUp(closeAfterMs = 0): void {
  generation += 1
  press.unbindTalk()
  const closing = connection
  if (closing && closeAfterMs > 0) {
    closeWhenAnswered(closing, closeAfterMs)
  } else {
    closing?.close()
  }
  connection = null
  watchThinking(null, () => {})
  bridge?.close()
  bridge = null
  reporter = null
  releaseLeft()
}

export const useChatVoiceStore = create<ChatVoiceState>((set, get) => ({
  chat: null,
  phase: 'idle',
  notice: null,
  panel: null,
  panelOpen: false,
  muted: false,
  paused: false,
  echoCancellation: null,
  microphone: '',
  startedAt: 0,
  model: '',
  waiting: 0,
  settings: loadVoiceSettings(),
  callSettings: {},
  microphoneId: loadMicrophoneId(),
  callMicrophoneId: '',
  history: loadVoiceHistory(),

  start: async (chat, options) => {
    const paused = options?.again === true && get().paused
    hangUp()
    const mine = generation
    set({
      chat,
      phase: 'connecting',
      notice: null,
      panel: null,
      muted: false,
      paused,
      echoCancellation: null,
      microphone: '',
      startedAt: Date.now(),
      model: '',
      waiting: 0,
      callSettings: get().settings,
      callMicrophoneId: get().microphoneId
    })
    const current = () => mine === generation
    // Set when another call takes this one over: it is what the page says when the service closes this one.
    let moved: string | null = null
    const failed = (reason: string) => {
      if (!current()) {
        return
      }
      hangUp()
      set({ phase: 'ended', notice: moved ?? reason })
    }
    try {
      // Loaded on the first call, so chats that never talk carry none of it.
      const [{ openChatVoiceConnection }, { openChatVoiceBridge }] = await Promise.all([
        import('./chat-voice-connection'),
        import('./chat-voice-bridge')
      ])
      if (!current()) {
        return
      }
      const done = new Set<string>()
      const send = (type: string, data: unknown) => connection?.send(type, data)
      // "pc": the voice service reads and writes the chats on this computer; this page only shows and follows.
      const pc = chatVoiceBridgeMode() === 'pc'
      // The lines of the chat a call moves to must not be filed under the one it leaves (item 358): panels wait for the move.
      const gate = createPanelGate({ get, set }, chat)
      const follow = async (entry: Record<string, unknown>): Promise<void> => {
        const sessionId = typeof entry.sessionId === 'string' ? entry.sessionId : ''
        const here = get().chat
        if (!sessionId || !here || here.sessionId === sessionId) {
          return
        }

        const { openVoiceChat } = await import('./chat-voice-directory-live')
        const next = openVoiceChat({
          sessionId: String(entry.sessionId ?? ''),
          hostId: String(entry.hostId ?? ''),
          botId: String(entry.botId ?? ''),
          label: String(entry.label ?? entry.title ?? '')
        })
        if (!next || !current() || next.sessionId !== sessionId) {
          return
        }
        if (!pc) {
          if (!reporter) {
            return
          }
          const previous = bridge
          bridge = openChatVoiceBridge(next, reporter)
          if (previous) {
            keepLeft(chatVoiceKey(here), previous)
          }
        }
        // The words being said belong to the chat they began in: a move ends the press.
        press.cancelTalk('moved')
        // Items of the chat left that wait for an answer are not this chat's.
        set({ chat: next, model: '', waiting: 0 })
      }
      const report = (snapshot: ChatVoiceSnapshot) => {
        const out = reportOf(snapshot, get())
        if (out) {
          set(out.patch ?? {})
          send('state', out.message)
        }
      }
      const opened = await openChatVoiceConnection(
        {
          // The chat bridge names a chat by its session; the page's own bridge by computer and session.
          chatKey: chatVoiceBridgeMode() === 'pc' ? `pc:${chat.sessionId}` : chatVoiceKey(chat),
          settings: get().settings,
          microphoneId: get().microphoneId,
          bridge: chatVoiceBridgeMode(),
          title: chat.title,
          paused
        },
        {
          onOpen: () => {
            if (current()) {
              set({ phase: 'live' })
              sendWantedVoiceModel(send)
              bridge?.report()
            }
          },
          onMessage: (data) => {
            if (data.type === 'end_done') {
              endingAnswered()
              return
            }
            if (!current()) {
              return void gate.late(data)
            }
            const notice = movedNotice(data)
            if (notice) {
              // This page stops listening, so that nothing said to the other call cuts the sentence being finished here.
              moved = notice
              set({ muted: true })
              press.syncMicrophone()
              return
            }
            if (
              handleCallMessage(data, set, get().finish) ||
              takeOwnVoiceMessage(data) ||
              takeVoiceModelMessage(data)
            ) {
              return
            }
            if (data.type === 'panel') {
              const panel = data as unknown as ChatVoicePanelData
              set({ panel })
              watchThinking(panel, (stuck) => current() && set({ panel: stuck }))
              gate.panel(panel)
              return
            }
            if (data.type === 'follow' && data.chat && typeof data.chat === 'object') {
              void gate.during(() => follow(data.chat as Record<string, unknown>))
              return
            }
            if (data.type === 'command') {
              performVoiceCommand(data as unknown as ChatVoiceCommand, get().chat, done, {
                bridge: () => bridge,
                send,
                current
              })
            }
          },
          onClose: failed,
          onMicrophoneLost: press.cancelTalk
        }
      )
      // Ended or restarted while the connection was still being set up.
      if (!current()) {
        opened.close()
        return
      }
      connection = opened
      // Every call starts in Normal; the service says which mode it is in.
      press.bindTalk(opened, get)
      set({
        echoCancellation: opened.echoCancellation,
        microphone: opened.microphone
      })
      if (pc) {
        // Nothing is read or sent from this page: the service does both.
        return
      }
      bridge = openChatVoiceBridge(chat, report)
      reporter = report
    } catch (error) {
      const denied = error instanceof DOMException && error.name === 'NotAllowedError'
      failed(
        denied
          ? 'The browser did not allow the microphone.'
          : `The voice could not start. ${error instanceof Error ? error.message : ''}`
      )
    }
  },

  end: () => {
    // The owner pressed End: the service is told first, so that a request already finished is sent, exactly as with "cut the call".
    // A dropped connection says nothing and keeps its request for the return. Nothing here waits for an answer.
    connection?.send('end', {})
    hangUp(CHAT_VOICE_END_GRACE_MS)
    get().finish()
  },

  // The call is over and the screen goes back to idle (the service already knows: it ended the call itself).
  finish: () => {
    hangUp()
    set({
      ...endedPatch(get()),
      chat: null,
      paused: false,
      phase: 'idle',
      notice: null,
      panel: null,
      panelOpen: false
    })
  },

  toggleMuted: () => {
    set({ muted: !get().muted })
    press.syncMicrophone()
  },
  setMode: (mode) => press.switchMode(mode),
  setNoisy: (on, live) => {
    set(press.changeNoisy(live && get().phase === 'live' ? connection : null, on, get()))
  },
  setOnlyYou: (on) => set(press.changeOnlyYou(connection, on, get())),
  setPaused: (paused) => connection?.send(paused ? 'pause' : 'resume', {}),
  stopTalking: () => connection?.send('stop_talking', {}),
  tryAgain: () => connection?.send('try_again', {}),
  cancelApproval: () => connection?.send('cancel_approval', {}),
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setSetting: (id, value) => {
    const settings = { ...get().settings }
    if (value === null) {
      delete settings[id]
    } else {
      settings[id] = value
    }
    // A voice belongs to its text-to-speech model.
    if (id === 'tts') {
      delete settings.voice
    }
    saveVoiceSettings(settings)
    set({ settings })
  },
  goToChat: (key) => press.goTo(connection, key),
  setMicrophone: (microphoneId) => {
    saveMicrophoneId(microphoneId)
    set({ microphoneId })
  }
}))
