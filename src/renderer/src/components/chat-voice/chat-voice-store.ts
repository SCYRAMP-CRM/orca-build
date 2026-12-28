// The one call in this window. It lives here, not in the composer, so it survives changing chats.
import { create } from 'zustand'
import type { ChatVoiceChat, ChatVoiceCommand } from './chat-voice-commands'
import type { ChatVoiceBridge } from './chat-voice-bridge'
import { chatVoiceKey } from './chat-voice-key'
import { routeVoiceCommand } from './chat-voice-routing'
import { keepLeft, leftBridge, leftKeys, releaseLeft } from './chat-voice-left'
import { chatVoiceBridgeMode } from './chat-voice-service'
import { handleCallMessage } from './chat-voice-pause'
import type { ChatVoiceConnection } from './chat-voice-connection'
import type { ChatVoiceSnapshot } from './chat-voice-snapshot'
import {
  loadMicrophoneId,
  loadVoiceHistory,
  loadVoiceSettings,
  mergeVoiceHistory,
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
  toggleMuted(): void
  /** The Pause and Resume buttons: the same state as saying "stop listening" and "resume listening". */
  setPaused(paused: boolean): void
  stopTalking(): void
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

function hangUp(): void {
  generation += 1
  connection?.close()
  connection = null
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
    const failed = (reason: string) => {
      if (!current()) {
        return
      }
      hangUp()
      set({ phase: 'ended', notice: reason })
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
        // Items of the chat left that wait for an answer are not this chat's.
        set({ chat: next, model: '', waiting: 0 })
      }
      const report = (snapshot: ChatVoiceSnapshot) => {
        // Only the chat the talk is in reports to the service.
        if (snapshot.key && get().chat && snapshot.key !== chatVoiceKey(get().chat!)) {
          return
        }
        const waiting = snapshot.approvals.length + snapshot.questions.length
        if (get().model !== snapshot.model || get().waiting !== waiting) {
          set({ model: snapshot.model, waiting })
        }
        // Without echo cancelling the voice could hear itself say yes, so only a tap allows.
        send(
          'state',
          get().echoCancellation === false
            ? {
                ...snapshot,
                approvals: snapshot.approvals.map((a) => ({ ...a, screenOnly: true }))
              }
            : snapshot
        )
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
              bridge?.report()
            }
          },
          onMessage: (data) => {
            if (!current()) {
              return
            }
            if (handleCallMessage(data, set, get().end)) {
              return
            }
            if (data.type === 'panel') {
              const panel = data as unknown as ChatVoicePanelData
              set({
                panel,
                history: mergeVoiceHistory(get().history, chatVoiceKey(chat), panel)
              })
              return
            }
            if (data.type === 'follow' && data.chat && typeof data.chat === 'object') {
              void follow(data.chat as Record<string, unknown>)
              return
            }
            if (data.type === 'command') {
              const command = data as unknown as ChatVoiceCommand
              if (done.has(command.id)) {
                return
              }
              done.add(command.id)
              const here = get().chat
              const route = routeVoiceCommand(command, here ? chatVoiceKey(here) : '', leftKeys())
              const target =
                route.kind === 'current'
                  ? bridge
                  : route.kind === 'left'
                    ? leftBridge(route.chatKey)
                    : null
              if (!target) {
                send('result', {
                  id: command.id,
                  ok: false,
                  error: route.kind === 'refused' ? route.error : 'The chat is not ready.'
                })
                return
              }
              void target.perform(command).then((result) => {
                if (current()) {
                  send('result', result)
                  bridge?.report()
                }
              })
            }
          },
          onClose: failed
        }
      )
      // Ended or restarted while the connection was still being set up.
      if (!current()) {
        opened.close()
        return
      }
      connection = opened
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
    hangUp()
    set({
      chat: null,
      paused: false,
      phase: 'idle',
      notice: null,
      panel: null,
      panelOpen: false
    })
  },

  toggleMuted: () => {
    const muted = !get().muted
    connection?.setMuted(muted)
    set({ muted })
  },
  setPaused: (paused) => connection?.send(paused ? 'pause' : 'resume', {}),
  stopTalking: () => connection?.send('stop_talking', {}),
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
  goToChat: (key) => connection?.send('go', { key }),
  setMicrophone: (microphoneId) => {
    saveMicrophoneId(microphoneId)
    set({ microphoneId })
  }
}))
