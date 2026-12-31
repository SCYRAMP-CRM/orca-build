// The cards a chat is waiting on, sorted by whether the Assistant may let them through. Only an
// ordinary permission card may: a question, a plan, a page to open and a card marked for a person
// only, which a held step of a worker is, stay where they are.
import type { AgentJournalRenderItem } from '../../../shared/agent-session/journal/agent-session-journal-types'
import { structuredAgentSessionPayloadFingerprint } from '../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import type { StructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-host'
import { mintAgentSessionOperationId } from '../../runtime/orchestration/mailbox/structured-pointer/structured-pointer-operation-id'
import { workerApprovalOption } from '../../runtime/orchestration/workers/approvals/worker-approval'

export type WaitingCard =
  | { kind: 'allow'; itemId: string; revision: number; optionId: string; title: string }
  | { kind: 'question' | 'plan' | 'other'; title: string }

const USER_ANSWERED_TOOLS: Readonly<Record<string, 'question' | 'plan'>> = {
  AskUserQuestion: 'question',
  ExitPlanMode: 'plan'
}

export function waitingCardOf(
  item: Pick<AgentJournalRenderItem, 'itemId' | 'revision' | 'body'>
): WaitingCard | null {
  const { body } = item
  if (body.kind === 'question') {
    return { kind: 'question', title: body.question.slice(0, 120) }
  }
  if (body.kind !== 'approval' || body.resolution.state !== 'pending') {
    return null
  }
  const title = (body.displayName ?? body.toolName ?? body.title).slice(0, 120)
  const answered = body.toolName ? USER_ANSWERED_TOOLS[body.toolName] : undefined
  if (answered) {
    return { kind: answered, title }
  }
  if (body.subject) {
    return { kind: body.subject.kind === 'plan' ? 'plan' : 'other', title }
  }
  const option = body.personOnly ? null : workerApprovalOption(body.options, 'allow')
  return option
    ? { kind: 'allow', itemId: item.itemId, revision: item.revision, optionId: option.id, title }
    : { kind: 'other', title }
}

export async function readWaitingCards(
  host: StructuredAgentSessionHost,
  sessionId: string
): Promise<{ cards: WaitingCard[]; busy: boolean }> {
  const work = await host.currentWork(sessionId)
  if (!work) {
    return { cards: [], busy: false }
  }
  return {
    cards: work.actionablePrompts().flatMap((item) => waitingCardOf(item) ?? []),
    busy: work.working()
  }
}

/** Presses Allow once on one card, as a person would. False when it was not there to press. */
export async function allowWaitingCard(
  host: StructuredAgentSessionHost,
  sessionId: string,
  card: Extract<WaitingCard, { kind: 'allow' }>,
  callerKey: string
): Promise<boolean> {
  const fence = host.deps.store.getConversation(sessionId)?.currentFence
  if (fence === undefined) {
    return false
  }
  const fields = { itemId: card.itemId, expectedRevision: card.revision, optionId: card.optionId }
  const result = await host.respondToPrompt(
    { callerKey },
    {
      envelope: {
        sessionId,
        clientOperationId: mintAgentSessionOperationId(Date.now()),
        expectedRuntimeFence: fence,
        payloadFingerprint: structuredAgentSessionPayloadFingerprint({
          method: 'agentSession.respondTo:approval',
          sessionId,
          fields
        })
      },
      kind: 'approval',
      ...fields
    }
  )
  return result.ok
}
