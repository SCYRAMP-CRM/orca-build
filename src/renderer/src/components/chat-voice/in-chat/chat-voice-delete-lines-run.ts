// The button's whole job (item 358): the server, then the open call, then this device's copy.
import { structuredAgentSessionHostSupports } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-support'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { chatVoiceKey } from '../chat-voice-key'
import { sendChatVoiceMessage, useChatVoiceStore } from '../chat-voice-store'
import { useClearedLinesStore } from './chat-voice-cleared-store'
import { forgetHistoryUpTo } from './chat-voice-in-chat-history'
import { deleteSavedLines, type DeleteLinesResult } from './chat-voice-delete-lines'

/** The chats with lines on this device, and the chat of the call that is open. */
export function chatKeysWithLines(): string[] {
  const { history, chat } = useChatVoiceStore.getState()
  const keys = Object.keys(history).filter((key) => (history[key]?.length ?? 0) > 0)
  if (chat) {
    keys.push(chatVoiceKey(chat))
  }
  return [...new Set(keys)]
}

export async function deleteSavedCallText(): Promise<DeleteLinesResult> {
  const keys = chatKeysWithLines()
  const result = await deleteSavedLines(keys, {
    supports: structuredAgentSessionHostSupports,
    call: (target, method, params) => callStructuredAgentSession(target, method, params)
  })
  if (result.deleted.length > 0) {
    // The voice service of a call that is open forgets what it holds of these chats (lines kept for the next message too).
    sendChatVoiceMessage('forget_lines', { keys: result.deleted })
  }
  // Only what the server confirmed goes, and only up to the time it cleared: a chat it refused keeps its lines, and later lines stay.
  for (const key of result.deleted) {
    const cleared = result.clearedAt[key] ?? 0
    if (cleared > 0) {
      useClearedLinesStore.getState().mark(key, cleared)
      const state = useChatVoiceStore.getState()
      const next = forgetHistoryUpTo(state.history, key, cleared)
      if (next !== state.history) {
        useChatVoiceStore.setState({ history: next })
      }
    }
  }
  return result
}
