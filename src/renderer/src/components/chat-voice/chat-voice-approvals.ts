// What a waiting permission request or question looks like to the voice. The voice may only allow a
// request whose whole operation can be said aloud; everything else is answered by a tap (a spoken
// "no" still refuses). Computed from the journal item only, never by a model.
import type { StructuredAgentSessionState } from '../../../../shared/agent-session/view/live-read/structured-agent-session-reducer'
import {
  pendingStructuredSessionPrompts,
  type StructuredPromptItem
} from '../../../../shared/agent-session/view/structured-agent-session-message-projection'
import type { AgentJournalPromptOption } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { readShellApprovalDetail } from '../../../../shared/agent-session/requests/prompts/agent-session-approval-shell-detail'
import { agentSessionPromptQuestions } from '../../../../shared/agent-session/requests/prompts/agent-session-question-answer'
import { isRecord } from '../../../../shared/agent-status/child-work/agent-status-child-work-value-guards'
import { normalizeToolInput } from '../../../../shared/native-chat/tools/native-chat-tool-summary'
import { redactVoiceText } from './chat-voice-redaction'

type ApprovalBody = Extract<StructuredPromptItem['body'], { kind: 'approval' }>

export type ChatVoiceApproval = {
  /** Item id and revision: a changed request is a new one, so an old yes cannot reach it. */
  id: string
  kind: 'command' | 'other'
  detail: string
  reason: string
  answerable: boolean
  screenOnly: boolean
}

export type ChatVoiceQuestion = {
  id: string
  answerable: boolean
  questions: {
    id: string
    question: string
    multiSelect: boolean
    options: { label: string; value: string }[]
  }[]
}

export function pendingPromptItems(state: StructuredAgentSessionState): StructuredPromptItem[] {
  return pendingStructuredSessionPrompts({
    journalItems: state.items,
    currentRequests: state.currentRequests,
    actionablePromptIds: state.actionablePromptIds
  })
}

/** The one option a decision may pick: allow once or reject once. None or several is null. */
export function singleApprovalOption(
  options: readonly AgentJournalPromptOption[],
  decision: 'accept' | 'decline'
): AgentJournalPromptOption | null {
  const intent = decision === 'accept' ? 'allow_once' : 'reject_once'
  const matching = options.filter((option) => option.intent === intent)
  return matching.length === 1 ? matching[0] : null
}

/** A shell command read whole from the request, or null when there is no exact command to say. */
function exactCommand(body: ApprovalBody): string | null {
  const detail = body.detail ?? ''
  const input = normalizeToolInput(detail)
  // A plain detail can be a reason in place of the command (Codex), so it is never read as one.
  if (!isRecord(input)) {
    return null
  }
  const shell = readShellApprovalDetail(detail, body.toolName, body.description)
  if (!shell || input.command !== shell.command) {
    return null
  }
  const extra = Object.entries(input).some(
    ([key, value]) =>
      key !== 'command' &&
      !(key === 'description' && typeof value === 'string') &&
      !(key === 'dangerouslyDisableSandbox' && value === false)
  )
  return extra ? null : shell.command
}

export function chatVoiceApproval(
  item: StructuredPromptItem & { body: ApprovalBody }
): ChatVoiceApproval {
  const { body } = item
  const command = exactCommand(body)
  const spoken =
    command !== null &&
    redactVoiceText(command) === command &&
    !body.personOnly &&
    body.subject === undefined &&
    body.blockedPath === undefined &&
    !item.shortened &&
    singleApprovalOption(body.options, 'accept') !== null
  const input = normalizeToolInput(body.detail ?? '')
  // A file request reads as its path, not as the raw tool input.
  const path = isRecord(input) && typeof input.file_path === 'string' ? input.file_path : null
  const title = [
    ...new Set([
      body.displayName ?? body.title,
      body.toolName,
      command ?? path ?? body.detail ?? ''
    ])
  ]
    .filter(Boolean)
    .join(': ')
  return {
    id: `${item.itemId}#${item.revision}`,
    kind: spoken ? 'command' : 'other',
    detail: spoken ? command : redactVoiceText(title).slice(0, 400),
    reason: redactVoiceText(body.description ?? '').slice(0, 200),
    answerable: true,
    screenOnly: !spoken
  }
}

export function chatVoiceRequests(state: StructuredAgentSessionState): {
  approvals: ChatVoiceApproval[]
  questions: ChatVoiceQuestion[]
} {
  const approvals: ChatVoiceApproval[] = []
  const questions: ChatVoiceQuestion[] = []
  for (const item of pendingPromptItems(state)) {
    if (item.body.kind === 'approval') {
      approvals.push(chatVoiceApproval({ ...item, body: item.body }))
      continue
    }
    const asked = agentSessionPromptQuestions(item.body)
    questions.push({
      id: `${item.itemId}#${item.revision}`,
      // A typed or skippable answer is given on screen.
      answerable: asked.every((question) => question.freeTextQuestionId === undefined),
      questions: asked.map((question) => ({
        id: question.id,
        question: redactVoiceText(question.question),
        multiSelect: question.multiSelect,
        options: question.options.map((option) => ({
          label: redactVoiceText(option.label),
          value: option.id
        }))
      }))
    })
  }
  return { approvals, questions }
}
