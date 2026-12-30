// The owner's decisions, applied by Orca after its own checks (step 5 of the plan): a hold answered
// yes or no, and an item's Needs you question answered with the owner's own words. What the model
// says about what the owner said is never used; Orca reads the owner's message from the chat's record.
import type { AgentJournalRenderItem } from '../../../shared/agent-session/journal/agent-session-journal-types'
import {
  type ChatLine,
  type YesVerdict,
  ownerSaidYes
} from '../../../shared/bots/assistant-owner-yes'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { answerWorkerApproval } from '../../runtime/rpc/methods/orchestration/worker/worker-approval-answer'
import { personSendsOf, typedInOrcaByPerson, typedOnAnotherDevice } from '../bot-typed-in-orca'
import { requireStructuredHost } from '../bot-chat-session'
import { updateAssistantBook } from './assistant-book'
import { readOpenHolds } from './assistant-holds'

/** How far back the Assistant chat is read for a yes: a day. */
const READ_BACK_MS = 24 * 60 * 60 * 1000
const OWNER_NO_REASON = 'The owner said no.'

function textOf(item: AgentJournalRenderItem): string {
  const body = item.body
  if (body.kind !== 'message') {
    return ''
  }
  return body.blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n')
}

/** The Assistant chat as lines, oldest first, each marked by who sent it as Orca recorded it:
 *  `owner` only for a message the owner typed or spoke in Orca (not a queued one, not another device). */
export async function readAssistantChatLines(
  runtime: OrcaRuntimeService,
  sessionId: string,
  since: number
): Promise<ChatLine[]> {
  const host = await requireStructuredHost(runtime)
  const reads = await host.journalReads(sessionId)
  const { snapshot } = await reads.operationWindow(
    { observedSince: since, withoutToolOutput: true },
    {}
  )
  const sends = personSendsOf(snapshot.submissions)
  return snapshot.items
    .filter((item) => item.body.kind === 'message')
    .toSorted((a, b) => a.sequence - b.sequence || (a.sequenceIndex ?? 0) - (b.sequenceIndex ?? 0))
    .map((item): ChatLine => {
      const body = item.body
      const owner =
        body.kind === 'message' &&
        body.role === 'user' &&
        typedInOrcaByPerson(item, sends) &&
        !typedOnAnotherDevice(item)
      return {
        id: item.itemId,
        at: item.observedAt,
        text: textOf(item),
        by: owner
          ? 'owner'
          : body.kind === 'message' && body.role === 'assistant'
            ? 'assistant'
            : 'other'
      }
    })
}

function usedYes(): Set<string> {
  return updateAssistantBook((book) => new Set(book.usedYes.map((entry) => entry.messageId)))
}

function markUsed(messageId: string): void {
  updateAssistantBook((book) => {
    book.usedYes.push({ messageId, at: Date.now() })
  })
}

export type HoldDecisionResult =
  | { decided: true; hold: number; decision: 'yes' | 'no' }
  | { decided: false; hold: number | null; reason: string; say: string }

type AnswerContext = Parameters<typeof answerWorkerApproval>[1]

/** Applies `assistant_decide`. `no` works at once. `yes` only when the owner's own message says so. */
export async function assistantDecide(
  runtime: OrcaRuntimeService,
  context: AnswerContext,
  assistantSessionId: string,
  input: { hold: number; decision: 'yes' | 'no' }
): Promise<HoldDecisionResult> {
  const holds = readOpenHolds(runtime)
  const hold = holds.find((entry) => entry.number === input.hold)
  if (!hold) {
    return {
      decided: false,
      hold: input.hold,
      reason: 'no_such_hold',
      say: `Hold ${input.hold} is not open now.`
    }
  }
  if (input.decision === 'no') {
    await answerWorkerApproval(
      {
        dispatch: hold.dispatchId,
        prompt: hold.approvalId,
        decision: 'deny',
        reason: OWNER_NO_REASON
      },
      context,
      { answeredBy: 'person', reason: OWNER_NO_REASON }
    )
    return { decided: true, hold: hold.number, decision: 'no' }
  }
  const chat = await readAssistantChatLines(runtime, assistantSessionId, hold.at - READ_BACK_MS)
  const verdict: YesVerdict = ownerSaidYes({ hold, openHolds: holds, chat, used: usedYes() })
  if (!verdict.ok) {
    return { decided: false, hold: hold.number, reason: verdict.reason, say: verdict.say }
  }
  // Used before the answer, so a second call with the same message can never answer twice.
  markUsed(verdict.messageId)
  await answerWorkerApproval(
    { dispatch: hold.dispatchId, prompt: hold.approvalId, decision: 'allow' },
    context,
    { answeredBy: 'person', reason: null }
  )
  return { decided: true, hold: hold.number, decision: 'yes' }
}

/** The owner's newest own message for `assistant_answer`: as written, newer than the question, not
 *  used before. Returns the words, or why not. */
export async function ownerWordsForAnswer(
  runtime: OrcaRuntimeService,
  assistantSessionId: string,
  questionAt: number
): Promise<{ ok: true; text: string; messageId: string } | { ok: false; say: string }> {
  const chat = await readAssistantChatLines(runtime, assistantSessionId, questionAt - 60_000)
  const newest = chat.findLast((line) => line.by === 'owner')
  if (!newest) {
    return {
      ok: false,
      say: 'Orca found no message of the owner’s to record. Ask them to answer here.'
    }
  }
  if (newest.at <= questionAt) {
    return { ok: false, say: 'The owner’s last message came before the question. Ask again.' }
  }
  if (usedYes().has(newest.id)) {
    return { ok: false, say: 'That message was already used as an answer. Ask the owner again.' }
  }
  return { ok: true, text: newest.text.trim().slice(0, 4000), messageId: newest.id }
}

export { markUsed as markOwnerMessageUsed }
