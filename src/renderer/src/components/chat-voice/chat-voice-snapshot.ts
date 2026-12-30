// The part of a chat the voice needs: which of its messages are being worked on or finished, what was
// answered, and what waits for a yes. The voice service (config/voice-layer/brain.py) reads this shape.
import type { StructuredAgentSessionState } from '../../../../shared/agent-session/view/live-read/structured-agent-session-reducer'
import type { AgentSessionStatusSummary } from '../../../../shared/agent-session/agent-session-wire'
import type {
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../../../shared/agent-session/journal/agent-session-journal-types'
import type { NativeChatBlock } from '../../../../shared/native-chat/native-chat-types'
import { agentJournalSubmissionKey } from '../../../../shared/agent-session/journal/agent-session-journal-item-key'
import { isRootAgentJournalItem } from '../../../../shared/agent-session/journal/agent-session-journal-producer'
import { dispatchWasWithdrawn } from '../../../../shared/agent-session/requests/structured-agent-session-dispatch-rejection'
import {
  chatVoiceRequests,
  type ChatVoiceApproval,
  type ChatVoiceQuestion
} from './chat-voice-approvals'
import { chatVoiceJobs, type ChatVoiceJob } from './chat-voice-jobs'
import { redactVoiceText } from './chat-voice-redaction'
import type { VoiceListedChat } from './chat-voice-directory'

const RUNS = 20
const RECENT = 6

export type ChatVoiceRunStatus =
  | 'queued'
  | 'starting'
  | 'running'
  | 'waiting'
  | 'completed'
  | 'failed'
  | 'cancelled'

export type ChatVoiceRun = {
  id: string
  status: ChatVoiceRunStatus
  /** Journal key of the message this run answers; a spoken message is matched by it. */
  messageId: string
  activity: string
  result: string
  error: string
}

const FULL_REPLY = 12_000

export type ChatVoiceSnapshot = {
  /** The chat this report is about: a report of any other chat is ignored by the service. */
  key: string
  /** Every chat the voice may go to, by title and state only. */
  chats: VoiceListedChat[]
  /** Set only for the Assistant chat, whose jobs run as supervised workers. */
  assistant?: boolean
  title: string
  model: string
  access: string
  runs: ChatVoiceRun[]
  background: boolean
  /** The work behind the conversation, running and just ended. */
  jobs: ChatVoiceJob[]
  /** Messages the chat holds until their turn. */
  queued: { id: string; text: string }[]
  approvals: ChatVoiceApproval[]
  questions: ChatVoiceQuestion[]
  recent: { role: string; text: string }[]
  lastReply: string
  /** The whole latest reply, for "read it all". */
  fullReply: string
}

/** The run id of a message the chat still holds in its queue. */
export const QUEUED_RUN_PREFIX = 'queued:'

function clip(text: string, max: number): string {
  const redacted = redactVoiceText(text)
  return redacted.length > max ? `${redacted.slice(0, max)}…` : redacted
}

function blocksText(blocks: readonly NativeChatBlock[]): string {
  return blocks
    .map((block) => (block.type === 'text' ? block.text : ''))
    .join(' ')
    .trim()
}

function messageText(item: AgentJournalRenderItem): string {
  return item.body.kind === 'message' ? blocksText(item.body.blocks) : ''
}

/** A few words on what a tool call is doing, safe to say aloud. */
function activityOf(item: AgentJournalRenderItem): string {
  const { body } = item
  if (body.kind === 'diff') {
    return `editing ${body.path.split(/[\\/]/).at(-1) ?? 'a file'}`
  }
  if (body.kind !== 'tool-call') {
    return ''
  }
  const input =
    body.input && typeof body.input === 'object' ? (body.input as Record<string, unknown>) : {}
  const described = typeof input.description === 'string' ? input.description : ''
  return clip(described || `using ${body.name}`, 160)
}

type TurnRow = AgentJournalRenderItem & {
  body: Extract<AgentJournalRenderItem['body'], { kind: 'turn' }>
}

function turnStatus(turn: TurnRow['body'], waiting: boolean): ChatVoiceRunStatus {
  if (turn.state === 'running') {
    return waiting ? 'waiting' : 'running'
  }
  if (turn.outcome === 'cancellation') {
    return 'cancelled'
  }
  if (turn.outcome === 'failure' || turn.state !== 'completed') {
    return 'failed'
  }
  return 'completed'
}

/** A message's key as the voice's own send knows it: the provider's key once accepted is mapped back to the send's key. */
export function ownMessageKeyOf(
  submissions: readonly AgentJournalSubmission[]
): (key: string) => string {
  const byProvider = new Map<string, AgentJournalSubmission>()
  for (const submission of submissions) {
    if (submission.providerItemId) {
      byProvider.set(submission.providerItemId, submission)
    }
  }
  return (key) => {
    const submission = byProvider.get(key)
    return submission ? agentJournalSubmissionKey(submission.clientMessageId) : key
  }
}

export function chatVoiceRuns(
  state: StructuredAgentSessionState,
  waiting: boolean
): ChatVoiceRun[] {
  const items = state.items.filter((item) => isRootAgentJournalItem(item))
  const turns = items.filter((item): item is TurnRow => item.body.kind === 'turn')
  // A turn names its opening message by the provider's key once accepted; ours is the send's key.
  const ownKey = ownMessageKeyOf(state.submissions)
  // A message that waited as a queued card is sent again under a key of its own when its turn comes; that send says which card it came from.
  // The voice knows its request by the card's key, so the turn answers to both.
  const cardOf = new Map<string, string>()
  for (const submission of state.submissions) {
    if (submission.queuedMessageId) {
      cardOf.set(
        agentJournalSubmissionKey(submission.clientMessageId),
        agentJournalSubmissionKey(submission.queuedMessageId)
      )
    }
  }

  const runs: ChatVoiceRun[] = []
  const answered = new Set<string>()
  // Messages of a turn that only made way for a newer one belong to the turn that follows it.
  let carried: string[] = []
  for (const turn of turns) {
    const messages = [...carried]
    carried = []
    if (turn.body.userItemId) {
      messages.push(ownKey(turn.body.userItemId))
    }
    for (const submission of state.submissions) {
      if (submission.answeredInTurn?.turnItemId === turn.itemId) {
        messages.push(agentJournalSubmissionKey(submission.clientMessageId))
      }
    }
    for (const message of messages.slice()) {
      const card = cardOf.get(message)
      if (card && !messages.includes(card)) {
        messages.push(card)
      }
    }
    if ((turn.body.steered || turn.body.outcome === 'superseded') && turn !== turns.at(-1)) {
      carried = messages
      continue
    }
    const own = items.filter(
      (item) => item.turnScope?.kind === 'turn' && item.turnScope.turnItemId === turn.itemId
    )
    const reply = own.findLast(
      (item) => item.body.kind === 'message' && item.body.role === 'assistant' && messageText(item)
    )
    const tool = own.findLast((item) => item.body.kind === 'tool-call' || item.body.kind === 'diff')
    const failure = own.findLast((item) => item.body.kind === 'status' && item.body.failure)
    const run = {
      id: turn.body.turnId,
      status: turnStatus(turn.body, waiting && turn === turns.at(-1)),
      activity: tool ? activityOf(tool) : '',
      result: reply ? clip(messageText(reply), 4000) : '',
      error: failure?.body.kind === 'status' ? clip(failure.body.text, 600) : ''
    }
    for (const messageId of messages.length > 0 ? messages : ['']) {
      answered.add(messageId)
      runs.push({ ...run, messageId })
    }
  }

  const empty = { activity: '', result: '', error: '' }
  for (const card of state.queuedMessages ?? []) {
    const messageId = agentJournalSubmissionKey(card.messageId)
    if (answered.has(messageId)) {
      continue // its turn has come: the run of that turn answers to this key
    }
    answered.add(messageId)
    runs.push({
      ...empty,
      id: `${QUEUED_RUN_PREFIX}${card.messageId}`,
      status: card.state === 'returned' ? 'failed' : 'queued',
      messageId
    })
  }
  // Sent, with no turn yet or refused: without this a failed send would look like it is still coming.
  for (const submission of state.submissions.slice(-RUNS)) {
    const messageId = agentJournalSubmissionKey(submission.clientMessageId)
    if (answered.has(messageId) || submission.keptAsQueuedMessageId) {
      continue
    }
    if (submission.dispatchState === 'rejected') {
      runs.push({
        ...empty,
        id: `send:${submission.clientMessageId}`,
        status: dispatchWasWithdrawn(submission) ? 'cancelled' : 'failed',
        messageId,
        error: clip(submission.reason ?? '', 600)
      })
    }
  }
  return runs.slice(-RUNS * 2)
}

export function chatVoiceSnapshot(
  state: StructuredAgentSessionState,
  status: AgentSessionStatusSummary | undefined,
  chat: { title: string; agent: string },
  where: { key: string; chats: VoiceListedChat[] } = { key: '', chats: [] }
): ChatVoiceSnapshot {
  const requests = chatVoiceRequests(state)
  const spoken = state.items.filter(
    (item) =>
      isRootAgentJournalItem(item) &&
      item.body.kind === 'message' &&
      (item.body.role === 'user' || item.body.role === 'assistant') &&
      messageText(item)
  )
  const reply = spoken.findLast(
    (item) => item.body.kind === 'message' && item.body.role === 'assistant'
  )
  return {
    key: where.key,
    chats: where.chats,
    ...(where.chats.some((entry) => entry.key === where.key && entry.kind === 'assistant')
      ? { assistant: true }
      : {}),
    title: chat.title,
    model: status?.model ?? chat.agent,
    access: '',
    runs: chatVoiceRuns(state, requests.approvals.length + requests.questions.length > 0),
    background: (state.backgroundTasks?.tasks?.length ?? 0) > 0,
    jobs: chatVoiceJobs(state),
    queued: (state.queuedMessages ?? []).slice(0, RUNS).map((card) => ({
      id: agentJournalSubmissionKey(card.messageId),
      text: clip(blocksText(card.body.blocks), 300)
    })),
    ...requests,
    recent: spoken.slice(-RECENT).map((item) => ({
      role: item.body.kind === 'message' ? item.body.role : '',
      text: clip(messageText(item), 600)
    })),
    lastReply: reply ? clip(messageText(reply), 2000) : '',
    fullReply: reply ? clip(messageText(reply), FULL_REPLY) : ''
  }
}
