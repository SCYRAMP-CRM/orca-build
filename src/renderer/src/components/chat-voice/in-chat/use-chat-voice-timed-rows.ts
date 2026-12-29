// The call's spoken lines as timed rows of one chat's message list (item 358). The list already draws such rows after the
// newest message before them, so they stand in time order with typed messages, tool work and answers, and the list's own
// scrolling, paging and search are untouched. Rows older than the loaded messages wait for the history they belong to.
import { createElement, useEffect, useId, useMemo } from 'react'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import type { NativeChatTimedRow } from '../../native-chat/conversation/slots/native-chat-timed-rows'
import { useChatVoiceStore } from '../chat-voice-store'
import { ChatVoiceInChatRow } from './ChatVoiceInChatRow'
import {
  NO_TURNS,
  turnsOfSession,
  voiceRowsOf,
  type ChatEvent,
  type VoiceJoin
} from './chat-voice-in-chat-lines'
import { useShowCallStore, useVoiceJoinStore } from './chat-voice-in-chat-store'
import { useSavedCallLines } from './use-saved-call-lines'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

/** The owner's messages by id with their words, and the chat's answers and messages by time. */
function readChat(messages: readonly NativeChatMessage[]): {
  texts: Map<string, string>
  events: ChatEvent[]
} {
  const texts = new Map<string, string>()
  const events: ChatEvent[] = []
  for (const message of messages) {
    const words = message.blocks.map((block) => (block.type === 'text' ? block.text : '')).join(' ')
    if (message.role === 'user') {
      texts.set(message.id, words)
    }
    if (message.timestamp !== null && words.trim() !== '') {
      if (message.role === 'user' || message.role === 'assistant') {
        events.push({
          at: message.timestamp,
          kind: message.role === 'user' ? 'user' : 'answer',
          id: message.id
        })
      }
    }
  }
  return { texts, events: events.toSorted((a, b) => a.at - b.at) }
}

/** `base`: the rows the list already has (a coordinator's worker approvals). Returned as it is while "Show the call" is Separate. */
export function useChatVoiceTimedRows(
  sessionId: string | null | undefined,
  messages: readonly NativeChatMessage[],
  base: readonly NativeChatTimedRow[] | undefined,
  enabled: boolean,
  /** The server that owns the chat, which also keeps the lines of its calls; without it only this browser's copy shows. */
  target?: RuntimeClientTarget
): readonly NativeChatTimedRow[] | undefined {
  const inChat = useShowCallStore((s) => s.mode === 'chat') && enabled && Boolean(sessionId)
  const kept = useChatVoiceStore((s) =>
    inChat && sessionId ? turnsOfSession(s.history, sessionId) : NO_TURNS
  )
  // The server's saved lines join the browser's copy: the same list on the phone, the PC and after a reload (display only).
  const turns = useSavedCallLines(target, sessionId, kept, inChat)
  const chat = useMemo(() => (inChat ? readChat(messages) : null), [inChat, messages])
  const built = useMemo(
    () => (chat && turns.length > 0 ? voiceRowsOf(turns, chat.texts, chat.events) : null),
    [chat, turns]
  )
  const list = useId()
  useEffect(() => {
    const joined: ReadonlyMap<string, VoiceJoin> = built?.joined ?? new Map()
    useVoiceJoinStore.getState().set(list, joined)
  }, [built, list])
  useEffect(() => () => useVoiceJoinStore.getState().drop(list), [list])
  return useMemo(() => {
    if (!built || built.rows.length === 0) {
      return base
    }
    const rows = built.rows.map((row) => ({
      key: row.key,
      at: row.at,
      node: createElement(ChatVoiceInChatRow, { row })
    }))
    return base?.length ? [...base, ...rows] : rows
  }, [built, base])
}
