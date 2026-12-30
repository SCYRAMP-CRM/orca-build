// What the voice's PC chat bridge (config/voice-layer/chat_bridge.mjs) needs from the app's own code, so that it reads and writes a chat
// exactly as the page does: the same reducer for the chat's history, the same snapshot for the voice, the same fence and fingerprint
// for writes. No browser or Electron code is used here; build-chat-pc.mjs bundles this file for the runner.
import type {
  AgentSessionHistoryPage,
  AgentSessionHistoryResult
} from '../../../../shared/agent-session/agent-session-wire'
import {
  EMPTY_STRUCTURED_AGENT_SESSION,
  reduceStructuredAgentSession,
  type StructuredAgentSessionState
} from '../../../../shared/agent-session/view/live-read/structured-agent-session-reducer'
import {
  structuredAgentSessionMessageSendMutation,
  structuredAgentSessionSendBody
} from '../../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import {
  createStructuredAgentSessionOperationId,
  structuredAgentSessionPayloadFingerprint
} from '../../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { agentJournalSubmissionKey } from '../../../../shared/agent-session/journal/agent-session-journal-item-key'
import {
  AGENT_SESSION_SPOKEN_SEND_RUNTIME_CAPABILITY,
  spokenOf
} from '../../../../shared/agent-session/journal/agent-journal-spoken'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import { pendingPromptItems, singleApprovalOption } from './chat-voice-approvals'
import { describeVoiceChat, type VoiceListedChat } from './chat-voice-directory'
import { chatVoiceSnapshot, type ChatVoiceSnapshot } from './chat-voice-snapshot'
import type { ChatRecord, VoiceRecordView } from './chat-voice-record'

export { createChatRecord } from './chat-voice-record'

export type PcRead = {
  snapshot: ChatVoiceSnapshot & { record?: VoiceRecordView }
  /** The chat's own fence at this read: a write made from it is refused if the chat has moved on since. */
  fence: number | null
  state: StructuredAgentSessionState
}

/** A long job pushes its own turn's row off the page, and the chat would then look idle while it works. The page names its latest
 *  turn apart from the rows, so that row is put back. */
function withLatestTurn(
  state: StructuredAgentSessionState,
  page: AgentSessionHistoryPage
): StructuredAgentSessionState {
  const latest = page.latestTurn
  if (!latest || state.items.some((item) => item.itemId === latest.itemId)) {
    return state
  }
  const first = state.items[0]
  return {
    ...state,
    items: [
      {
        itemId: latest.itemId,
        revision: 0,
        body: { kind: 'turn', ...latest.turn },
        sequence: Math.max(0, (first?.sequence ?? 1) - 1),
        observedAt: latest.observedAt
      },
      ...state.items
    ]
  }
}

/** A history page as the chat's state, and the report the voice service reads. */
export function readVoiceChat(
  result: AgentSessionHistoryResult,
  chat: { title: string; agent: string },
  where: { key: string; chats: VoiceListedChat[] }
): PcRead {
  const page: AgentSessionHistoryPage = result.page
  const read = reduceStructuredAgentSession(EMPTY_STRUCTURED_AGENT_SESSION, {
    type: 'history-page',
    page
  })
  const state = withLatestTurn(read, page)
  return { snapshot: chatVoiceSnapshot(state, undefined, chat, where), fence: state.fence, state }
}

/** The same read with the whole chat's record in its report. Only the bridge's report carries it: the page's own report stays small. */
export function withChatRecord(read: PcRead, record: ChatRecord, unloaded: boolean): PcRead {
  return { ...read, snapshot: { ...read.snapshot, record: record.view(unloaded) } }
}

export { assistantVoiceChat } from './chat-voice-directory'

export function listVoiceChatsOf(
  bot: { hostId: string; id: string; name?: string },
  chats: readonly BotChatTreeChat[],
  keyOf: (sessionId: string) => string
): VoiceListedChat[] {
  return chats.flatMap((chat) => describeVoiceChat(bot, chat, keyOf) ?? [])
}

export const takesSpokenMark = (capabilities: unknown): boolean =>
  Array.isArray(capabilities) && capabilities.includes(AGENT_SESSION_SPOKEN_SEND_RUNTIME_CAPABILITY)

export type PcWrite = { method: string; params: Record<string, unknown> }

export function newOperationId(randomUuid: () => string): string {
  return createStructuredAgentSessionOperationId(randomUuid)
}

/** A message for the chat. `queue` waits its turn behind running work; otherwise it joins the running turn. */
export function sendWrite(input: {
  sessionId: string
  operationId: string
  fence: number
  text: string
  queue: boolean
  /** Set for a server that takes the spoken mark: what was said in the call since the last message. */
  spoken?: { call?: unknown; job?: unknown }
}): PcWrite & { messageKey: string } {
  const params = structuredAgentSessionMessageSendMutation({
    sessionId: input.sessionId,
    clientOperationId: input.operationId,
    expectedRuntimeFence: input.fence,
    body: {
      ...structuredAgentSessionSendBody(input.text, []),
      ...(input.spoken ? { spoken: spokenOf(input.spoken.call, input.spoken.job) } : {})
    },
    ...(input.queue ? { delivery: 'queue-if-active' as const } : {})
  })
  return {
    method: 'agentSession.send',
    params: params as unknown as Record<string, unknown>,
    messageKey: agentJournalSubmissionKey(input.operationId)
  }
}

function mutation(input: {
  sessionId: string
  operationId: string
  fence: number
  method: string
  fingerprintMethod: string
  fields: Record<string, unknown>
}): PcWrite {
  return {
    method: input.method,
    params: {
      envelope: {
        sessionId: input.sessionId,
        clientOperationId: input.operationId,
        expectedRuntimeFence: input.fence,
        payloadFingerprint: structuredAgentSessionPayloadFingerprint({
          method: input.fingerprintMethod,
          sessionId: input.sessionId,
          fields: input.fields
        })
      },
      ...input.fields
    }
  }
}

export type PcCommand =
  | { op: 'interrupt' }
  | { op: 'cancel_queued'; runId: string }
  /** Stops the work behind the conversation: one job by its task id, or all of it. */
  | { op: 'stop_background'; taskId?: string }
  | { op: 'approve'; requestId: string; decision: 'accept' | 'decline' }
  | { op: 'answer'; requestId: string; answers: Record<string, string> }

/** The write a command means in a chat as it is right now, or why there is none (the request changed, or needs a tap). */
export function commandWrite(
  command: PcCommand,
  read: PcRead,
  sessionId: string,
  operationId: string
): PcWrite | { refused: string } {
  const fence = read.fence
  if (fence === null) {
    return { refused: 'The chat is not ready.' }
  }
  const base = { sessionId, operationId, fence }
  if (command.op === 'interrupt') {
    return mutation({
      ...base,
      method: 'agentSession.cancel',
      fingerprintMethod: 'agentSession.cancel',
      fields: {}
    })
  }
  if (command.op === 'stop_background') {
    const { taskId } = command
    return mutation({
      ...base,
      method: 'agentSession.cancel',
      fingerprintMethod: 'agentSession.cancel',
      // The server wants a turn named here too; this is the name the app's own Stop button gives.
      fields: {
        turnId: 'background-tasks',
        scope: 'background-tasks',
        ...(taskId ? { taskId } : {})
      }
    })
  }
  if (command.op === 'cancel_queued') {
    return mutation({
      ...base,
      method: 'agentSession.queuedMessageDelete',
      fingerprintMethod: 'agentSession.queuedMessageDelete',
      fields: { messageId: command.runId.replace(/^queued:/, '') }
    })
  }
  const [itemId, revision] = command.requestId.split(/#(?=\d+$)/)
  const item = pendingPromptItems(read.state).find((prompt) => prompt.itemId === itemId)
  // An old or changed request is gone from the chat as it is now: it can never be allowed.
  if (!item || String(item.revision) !== revision) {
    return { refused: 'That request changed or is already answered.' }
  }
  const target = { itemId: item.itemId, expectedRevision: item.revision }
  if (command.op === 'approve') {
    const option =
      item.body.kind === 'approval'
        ? singleApprovalOption(item.body.options, command.decision)
        : null
    if (!option) {
      return { refused: 'That has to be answered on screen.' }
    }
    return mutation({
      ...base,
      method: 'agentSession.respondToApproval',
      fingerprintMethod: 'agentSession.respondTo:approval',
      fields: { ...target, optionId: option.id }
    })
  }
  return mutation({
    ...base,
    method:
      item.body.kind === 'approval'
        ? 'agentSession.respondToApproval'
        : 'agentSession.respondToQuestion',
    fingerprintMethod: `agentSession.respondTo:${item.body.kind}`,
    fields: {
      ...target,
      answers: Object.entries(command.answers).map(([questionId, optionId]) => ({
        questionId,
        optionIds: [optionId]
      }))
    }
  })
}

/** Whether the chat waits on an answer: a message is then queued, never lost behind the request. */
export function chatHoldsRequest(read: PcRead): boolean {
  return pendingPromptItems(read.state).length > 0
}
export { redactVoiceText } from './chat-voice-redaction'
