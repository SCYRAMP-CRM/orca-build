// What the owner themselves wrote or said in ONE chat, over its whole record (item 357, "What did I ask you earlier?"): the voice's
// budgeted view drops old messages, and a look-up by keywords cannot answer a question about time.
import type { AgentJournalRenderItem } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { redactVoiceText } from './chat-voice-redaction'
import { messageTextOf, oneLine } from './chat-voice-record-words'

export type AskedMessage = { text: string; at: number; spoken?: true }

const ASKED_CHARS = 200
const ASKED_MOST = 300
const ASKED_FIRST = 5

/** Another person's account or another agent is not the owner, whatever the chat shows it as. */
function byOwner(item: AgentJournalRenderItem): boolean {
  const { body } = item
  if (body.kind !== 'message' || body.role !== 'user' || body.from) {
    return false
  }
  const typist = body.typedBy
  return !(typist?.by === 'agent' || (typist?.by === 'device' && typist.own === false))
}

/** The owner's messages since `since` (ms), oldest first. Of very many, the first few and the newest, with how many are between. */
export function askedByOwner(
  items: AgentJournalRenderItem[],
  since = 0
): { messages: AskedMessage[]; left: number } {
  const all = items.flatMap((item): AskedMessage[] => {
    if (item.observedAt < since || !byOwner(item)) {
      return []
    }
    const text = oneLine(redactVoiceText(messageTextOf(item)), ASKED_CHARS)
    const spoken = item.body.kind === 'message' && item.body.spoken
    return text ? [{ text, at: item.observedAt, ...(spoken ? { spoken: true as const } : {}) }] : []
  })
  const left = Math.max(0, all.length - ASKED_MOST)
  return {
    messages: left
      ? [...all.slice(0, ASKED_FIRST), ...all.slice(all.length - ASKED_MOST + ASKED_FIRST)]
      : all,
    left
  }
}
