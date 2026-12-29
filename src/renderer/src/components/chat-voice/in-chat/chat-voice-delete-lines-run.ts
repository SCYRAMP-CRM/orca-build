// The button's whole job (item 358): the server, then the open call, then this device's copy.
import { structuredAgentSessionHostSupports } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-support'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { chatVoiceKey } from '../chat-voice-key'
import { sendChatVoiceMessage, useChatVoiceStore } from '../chat-voice-store'
import { useClearedLinesStore } from './chat-voice-cleared-store'
import { forgetHistoryOf, forgetHistoryUpTo } from './chat-voice-in-chat-history'
import { deleteSavedLines, type DeleteLinesResult } from './chat-voice-delete-lines'

/**
 * The chats with lines on this device, the chat of the call that is open, and the chats the server was seen to hold lines for, whichever
 * device made the call. A copy that exists only in another device's browser is not reached from here.
 */
export function chatKeysWithLines(): string[] {
  const { history, chat } = useChatVoiceStore.getState()
  const keys = Object.keys(history).filter((key) => (history[key]?.length ?? 0) > 0)
  keys.push(...Object.keys(useClearedLinesStore.getState().held))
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
  // What the server confirmed goes up to the time it cleared (later lines stay). A chat whose server did not delete: this device's own copy
  // goes all the same, and the page goes on showing what the server still holds, so the note and what is shown agree.
  const own = useChatVoiceStore.getState()
  const gone = forgetHistoryOf(own.history, result.notDeleted)
  if (gone !== own.history) {
    useChatVoiceStore.setState({ history: gone })
  }
  for (const key of result.deleted) {
    useClearedLinesStore.getState().release(key)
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
