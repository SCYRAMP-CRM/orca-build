// Reads the lines of a call from the Orca server that keeps the chat, once when the list opens and again when a call ends, so that the
// phone, the PC and a reload show the same rows (item 357 F). Display only: nothing here goes into the chat's session or context.
import { useEffect, useMemo, useState } from 'react'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { structuredAgentSessionHostSupports } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-support'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import type { ChatVoiceTurn } from '../chat-voice-memory'
import { useChatVoiceStore } from '../chat-voice-store'
import { mergeSavedLines, SAVED_LINES_CAPABILITY, savedLinesOf } from './chat-voice-saved-lines'

const NONE: readonly ChatVoiceTurn[] = []

/** The kept lines with the server's, as one list that keeps its identity until something in it changes. */
export function useSavedCallLines(
  target: RuntimeClientTarget | undefined,
  sessionId: string | null | undefined,
  kept: readonly ChatVoiceTurn[],
  enabled: boolean
): readonly ChatVoiceTurn[] {
  const [saved, setSaved] = useState<readonly ChatVoiceTurn[]>(NONE)
  // A call that ends is a moment the server has the call's last lines.
  const ended = useChatVoiceStore((state) => state.phase === 'ended' || state.phase === 'idle')
  useEffect(() => {
    if (!enabled || !target || !sessionId) {
      setSaved(NONE)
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
          setSaved(savedLinesOf(answer))
        }
      } catch {
        // A server that cannot answer leaves the browser's own copy as it is.
      }
    })()
    return () => {
      stale = true
    }
  }, [enabled, target, sessionId, ended])
  return useMemo(() => mergeSavedLines(kept, saved), [kept, saved])
}
