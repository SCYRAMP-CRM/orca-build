// While a call moves to another chat, the panels that arrive wait (item 358): the lines of the chat it moves to must not be filed under
// the chat it leaves. They are filed once the move is over. With the call shown in the chat that is the chat it moved to; with the call
// shown separately every line stays under the chat the call began in, exactly as before this item.
import type { ChatVoiceChat } from '../chat-voice-commands'
import { chatVoiceKey } from '../chat-voice-key'
import {
  mergeVoiceHistory,
  type ChatVoicePanelData,
  type ChatVoiceTurn
} from '../chat-voice-memory'
import { useShowCallStore } from './chat-voice-in-chat-store'
import { forgetHeldLines } from './chat-voice-reconcile'

type Kept = { history: Record<string, ChatVoiceTurn[]>; chat: ChatVoiceChat | null }

/** `fallback`: the chat the call began in. */
export function createPanelGate(
  store: { get(): Kept; set(patch: { history: Kept['history'] }): void },
  fallback: ChatVoiceChat
): {
  /** Runs a move; panels that arrive meanwhile wait for it. */
  during(move: () => Promise<void>): Promise<void>
  /** A panel arrived: filed now, or when the move is over. */
  panel(panel: ChatVoicePanelData): void
  /** What the service says after End while it answers: the words it heard just before are still kept. */
  late(message: { type?: unknown }): void
} {
  // A new call starts a new service state: what an earlier call's reports held says nothing about this one's.
  forgetHeldLines()
  const file = (panel: ChatVoicePanelData): void =>
    store.set({
      history: mergeVoiceHistory(
        store.get().history,
        chatVoiceKey(
          useShowCallStore.getState().mode === 'chat' ? (store.get().chat ?? fallback) : fallback
        ),
        panel
      )
    })
  let moving = 0
  let waiting: ChatVoicePanelData | null = null
  return {
    async during(move) {
      moving += 1
      try {
        await move()
      } finally {
        moving -= 1
        if (moving === 0 && waiting) {
          const panel = waiting
          waiting = null
          file(panel)
        }
      }
    },
    late(message) {
      if (message.type === 'panel') {
        file(message as unknown as ChatVoicePanelData)
      }
    },
    panel(panel) {
      if (moving > 0) {
        waiting = panel
      } else {
        file(panel)
      }
    }
  }
}
