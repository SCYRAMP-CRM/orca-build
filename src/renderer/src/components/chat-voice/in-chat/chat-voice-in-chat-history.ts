// What this device keeps of the calls, for the call shown in the chat (item 358): the end of a call, and deleting the saved text.
import { chatVoiceKey } from '../chat-voice-key'
import { saveVoiceHistory, type ChatVoiceTurn } from '../chat-voice-memory'
import type { ChatVoiceChat } from '../chat-voice-commands'
import { useShowCallStore } from './chat-voice-in-chat-store'

type History = Record<string, ChatVoiceTurn[]>

const TURNS_PER_CHAT = 200

/** One quiet line after the last one: "Call ended · 4:12". Kept with the other lines, so a reload shows it in place. */
export function callEndedHistory(
  history: History,
  chat: ChatVoiceChat,
  startedAt: number,
  now: number
): History {
  const key = chatVoiceKey(chat)
  const turn: ChatVoiceTurn = {
    who: 'note',
    at: now / 1000,
    text: 'Call ended',
    ended: Math.max(0, Math.round((now - startedAt) / 1000))
  }
  const next = { ...history, [key]: [...(history[key] ?? []), turn].slice(-TURNS_PER_CHAT) }
  saveVoiceHistory(next)
  return next
}

/** Deletes the kept lines of one chat, or of all. */
export function forgetHistory(history: History, chatKey?: string): History {
  const next: History = chatKey === undefined ? {} : { ...history }
  if (chatKey !== undefined) {
    delete next[chatKey]
  }
  saveVoiceHistory(next)
  return next
}

/** Drops the lines of one chat that are at or before `clearedAt` (the server's "deleted up to"); the same history comes back when nothing goes. */
export function forgetHistoryUpTo(history: History, chatKey: string, clearedAt: number): History {
  const turns = history[chatKey]
  if (!turns || !turns.some((turn) => turn.at <= clearedAt)) {
    return history
  }
  const next = { ...history, [chatKey]: turns.filter((turn) => turn.at > clearedAt) }
  saveVoiceHistory(next)
  return next
}

/** Deletes this device's own copy of the lines of these chats, all of them. */
export function forgetHistoryOf(history: History, chatKeys: readonly string[]): History {
  if (!chatKeys.some((key) => (history[key]?.length ?? 0) > 0)) {
    return history
  }
  const next: History = { ...history }
  for (const key of chatKeys) {
    delete next[key]
  }
  saveVoiceHistory(next)
  return next
}

/** Whether a call leaves a quiet "Call ended" line in the chat. Off: the lines just stay, as in the Claude app. */
export const LINE_AT_END = false

/** What the store keeps when a call ends: with the line switched on, one more line; otherwise nothing changes. */
export function endedPatch(
  state: {
    phase: string
    chat: ChatVoiceChat | null
    startedAt: number
    history: History
  },
  withLine = LINE_AT_END
): { history: History } | null {
  return withLine &&
    state.phase === 'live' &&
    state.chat &&
    useShowCallStore.getState().mode === 'chat'
    ? { history: callEndedHistory(state.history, state.chat, state.startedAt, Date.now()) }
    : null
}
