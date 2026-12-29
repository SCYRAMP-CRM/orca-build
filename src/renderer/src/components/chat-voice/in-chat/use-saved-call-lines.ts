// Reads the lines of a call from the Orca server that keeps the chat, once when the list opens and again when a call ends, so that the
// phone, the PC and a reload show the same rows (item 357 F). Display only: nothing here goes into the chat's session or context.
import { useEffect, useMemo, useState } from 'react'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { structuredAgentSessionHostSupports } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-support'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import type { ChatVoiceTurn } from '../chat-voice-memory'
import { useChatVoiceStore } from '../chat-voice-store'
import { chatVoiceKey } from '../chat-voice-key'
import { useClearedLinesStore } from './chat-voice-cleared-store'
import { forgetHistoryUpTo } from './chat-voice-in-chat-history'
import {
  clearedAtOf,
  mergeSavedLines,
  SAVED_LINES_CAPABILITY,
  savedLinesOf
} from './chat-voice-saved-lines'

const NONE: readonly ChatVoiceTurn[] = []

/** The kept lines with the server's, as one list that keeps its identity until something in it changes. */
export function useSavedCallLines(
  target: RuntimeClientTarget | undefined,
  sessionId: string | null | undefined,
  kept: readonly ChatVoiceTurn[],
  enabled: boolean
): readonly ChatVoiceTurn[] {
  const [saved, setSaved] = useState<readonly ChatVoiceTurn[]>(NONE)
  const [clearedAt, setClearedAt] = useState(0)
  // A call that ends is a moment the server has the call's last lines.
  const ended = useChatVoiceStore((state) => state.phase === 'ended' || state.phase === 'idle')
  // This page's own delete: the lines it had loaded go at once, without a reload.
  const chatKey = target && sessionId ? chatVoiceKey({ sessionId, target }) : ''
  const clearedHere = useClearedLinesStore((state) => state.at[chatKey] ?? 0)
  // Back on the page (another device may have deleted meanwhile): the server's word is read again.
  const [returns, setReturns] = useState(0)
  useEffect(() => {
    const back = (): void => {
      if (document.visibilityState !== 'hidden') {
        setReturns((n) => n + 1)
      }
    }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    return () => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('focus', back)
    }
  }, [])
  useEffect(() => {
    if (!enabled || !target || !sessionId) {
      setSaved(NONE)
      setClearedAt(0)
      return
    }
    let stale = false
    void (async () => {
      try {
        if (!(await structuredAgentSessionHostSupports(target, SAVED_LINES_CAPABILITY))) {
          return
        }
        const answer = await callStructuredAgentSession<unknown>(target, 'chatVoiceLines.read', {
          sessionId
        })
        if (!stale) {
          const cleared = clearedAtOf(answer)
          const lines = savedLinesOf(answer)
          setSaved(lines)
          // The server holds lines for this chat, whichever device made the call: the delete button reaches them.
          if (lines.some((line) => line.at > cleared)) {
            useClearedLinesStore.getState().hold(chatVoiceKey({ sessionId, target }))
          }
          setClearedAt(cleared)
          if (cleared > 0) {
            // Deleted on another device of the owner (or earlier here): this device's own copy goes too.
            const key = chatVoiceKey({ sessionId, target })
            const state = useChatVoiceStore.getState()
            const next = forgetHistoryUpTo(state.history, key, cleared)
            if (next !== state.history) {
              useChatVoiceStore.setState({ history: next })
            }
          }
        }
      } catch {
        // A server that cannot answer leaves the browser's own copy as it is.
      }
    })()
    return () => {
      stale = true
    }
  }, [enabled, target, sessionId, ended, returns])
  const cleared = Math.max(clearedAt, clearedHere)
  return useMemo(() => mergeSavedLines(kept, saved, cleared), [kept, saved, cleared])
}
