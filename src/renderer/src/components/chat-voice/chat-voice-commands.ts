// What the voice may do in its chat: send, stop, take a queued message back, and answer a request.
// Each goes through the chat's own calls with the signed-in session, so the chat's model, effort and
// access apply exactly as for a typed message.
import type { StructuredAgentSessionState } from '../../../../shared/agent-session/view/live-read/structured-agent-session-reducer'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { agentJournalSubmissionKey } from '../../../../shared/agent-session/journal/agent-session-journal-item-key'
import { AGENT_SESSION_QUEUED_MESSAGES_RUNTIME_CAPABILITY } from '../../../../shared/agent-session/capabilities/agent-session-runtime-capabilities'
import {
  AGENT_SESSION_SPOKEN_SEND_RUNTIME_CAPABILITY,
  spokenOf,
  type AgentJournalCallLine
} from '../../../../shared/agent-session/journal/agent-journal-spoken'
import { AGENT_SESSION_CONVERSATION_STOP_RUNTIME_CAPABILITY } from '../../../../shared/agent-session/lifecycle/stopping/agent-session-stop-capabilities'
import {
  sendStructuredAgentSessionMessage,
  stopStructuredAgentSessionSends
} from '@/components/native-chat/session/structured/delivery/structured-agent-session-message-sender'
import { respondToStructuredAgentSessionPrompt } from '@/components/native-chat/prompts/structured-agent-session-prompt-response'
import { structuredAgentSessionHostSupports } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-support'
import { chatWriterFor, type ChatWrite } from './chat-voice-write'
import { pendingPromptItems, singleApprovalOption } from './chat-voice-approvals'

export type ChatVoiceCommand = {
  id: string
  /** The chat this was said for. A command is carried out there or refused; see chat-voice-routing. */
  chatKey?: string
} & (
  | {
      op: 'send'
      text: string
      mode: 'queue' | 'steer'
      call?: AgentJournalCallLine[]
      job?: string
    }
  | { op: 'interrupt'; runId: string }
  | { op: 'cancel_queued'; runId: string }
  | { op: 'approve'; requestId: string; decision: 'accept' | 'decline' }
  | { op: 'answer'; requestId: string; answers: Record<string, string> }
)

export type ChatVoiceCommandResult = {
  id: string
  ok: boolean
  error: string
  /** The journal key of a sent message, so the voice can follow its turn. */
  messageId?: string
}

export type ChatVoiceChat = {
  sessionId: string
  target: RuntimeClientTarget
  agent: string
  title: string
  /** Where the chat is on screen, for going back to it. */
  tabId?: string
  worktreeId?: string | null
}

const CAPABILITY = {
  queue: AGENT_SESSION_QUEUED_MESSAGES_RUNTIME_CAPABILITY,
  'conversation-stop': AGENT_SESSION_CONVERSATION_STOP_RUNTIME_CAPABILITY,
  spoken: AGENT_SESSION_SPOKEN_SEND_RUNTIME_CAPABILITY
} as const

/** Kept free of the app's stores so the rules can be tested with stand-ins. */
export type ChatVoiceCommandPorts = {
  state(): StructuredAgentSessionState
  send: typeof sendStructuredAgentSessionMessage
  stopSends: typeof stopStructuredAgentSessionSends
  supports(capability: 'queue' | 'conversation-stop' | 'spoken'): Promise<boolean>
  writeFor(fence: number): ChatWrite
  respond: typeof respondToStructuredAgentSessionPrompt
}

export function chatVoiceCommandPorts(
  chat: ChatVoiceChat,
  state: () => StructuredAgentSessionState
): ChatVoiceCommandPorts {
  return {
    state,
    send: sendStructuredAgentSessionMessage,
    stopSends: stopStructuredAgentSessionSends,
    supports: (capability) =>
      structuredAgentSessionHostSupports(chat.target, CAPABILITY[capability]),
    writeFor: (fence) =>
      chatWriterFor({ sessionId: chat.sessionId, target: chat.target, fence }).writeToChat,
    respond: respondToStructuredAgentSessionPrompt
  }
}

class Refused extends Error {}

function requireFence(state: StructuredAgentSessionState): number {
  if (state.fence === null) {
    throw new Refused('The chat is not ready.')
  }
  return state.fence
}

function promptFor(state: StructuredAgentSessionState, requestId: string) {
  const [itemId, revision] = requestId.split(/#(?=\d+$)/)
  const item = pendingPromptItems(state).find((prompt) => prompt.itemId === itemId)
  if (!item || String(item.revision) !== revision) {
    throw new Refused('That request changed or is already answered.')
  }
  return item
}

async function send(
  chat: ChatVoiceChat,
  ports: ChatVoiceCommandPorts,
  command: Extract<ChatVoiceCommand, { op: 'send' }>
): Promise<string> {
  const state = ports.state()
  requireFence(state)
  const busy = state.working === true || state.latestTurn?.turn.state === 'running'
  const blocked = pendingPromptItems(state).length > 0
  // A plain send joins the running turn where the agent allows it; a queued one waits its turn.
  let delivery: 'queue-if-active' | undefined
  if (command.mode === 'queue' || blocked) {
    if (await ports.supports('queue')) {
      delivery = 'queue-if-active'
    } else if (busy || blocked) {
      throw new Refused('The chat is busy and cannot queue.')
    }
  }
  const spoken = await ports.supports('spoken')
  const sent = ports.send({
    sessionId: chat.sessionId,
    target: chat.target,
    text: command.text,
    callerKeepsText: true,
    ...(spoken ? { spoken: spokenOf(command.call, command.job) } : {}),
    ...(delivery ? { delivery } : {})
  })
  if (!sent) {
    throw new Refused('The chat is holding messages right now.')
  }
  const settled = await sent.settlement
  if (settled.outcome === 'returned' || settled.outcome === 'dropped') {
    throw new Refused('The message did not reach the chat.')
  }
  return agentJournalSubmissionKey(sent.clientMessageId)
}

async function write(
  ports: ChatVoiceCommandPorts,
  method: string,
  fields: Record<string, unknown>
): Promise<void> {
  const outcome = await ports.writeFor(requireFence(ports.state()))(method, method, fields)
  if (outcome.kind !== 'done') {
    throw new Refused('The chat did not accept it.')
  }
}

async function respond(
  chat: ChatVoiceChat,
  ports: ChatVoiceCommandPorts,
  command: Extract<ChatVoiceCommand, { op: 'approve' | 'answer' }>
): Promise<void> {
  const state = ports.state()
  const fence = requireFence(state)
  const item = promptFor(state, command.requestId)
  let response: Parameters<typeof respondToStructuredAgentSessionPrompt>[0]['response']
  if (command.op === 'approve') {
    const option =
      item.body.kind === 'approval'
        ? singleApprovalOption(item.body.options, command.decision)
        : null
    if (!option) {
      throw new Refused('That has to be answered on screen.')
    }
    response = { kind: 'option', optionId: option.id }
  } else {
    response = {
      kind: 'answers',
      answers: Object.entries(command.answers).map(([questionId, optionId]) => ({
        questionId,
        optionIds: [optionId]
      }))
    }
  }
  const writeToChat = ports.writeFor(fence)
  const value = await ports.respond({
    item,
    response,
    action: {
      target: chat.target,
      write: async <T>(method: string, fingerprint: string, fields: Record<string, unknown>) => {
        const outcome = await writeToChat<T>(method, fingerprint, fields)
        return outcome.kind === 'done' ? outcome : { ...outcome, notice: '' }
      },
      mutate: async <T>(method: string, fingerprint: string, fields: Record<string, unknown>) => {
        const outcome = await writeToChat<T>(method, fingerprint, fields)
        return outcome.kind === 'done' ? outcome.value : null
      }
    }
  })
  if (value === null) {
    throw new Refused('The chat did not accept the answer.')
  }
}

export async function runChatVoiceCommand(
  chat: ChatVoiceChat,
  ports: ChatVoiceCommandPorts,
  command: ChatVoiceCommand
): Promise<ChatVoiceCommandResult> {
  try {
    switch (command.op) {
      case 'send':
        return {
          id: command.id,
          ok: true,
          error: '',
          messageId: await send(chat, ports, command)
        }
      case 'interrupt': {
        const whole = await ports.supports('conversation-stop')
        // Withdraw unsent work first, as the chat's own Stop does.
        ports.stopSends(chat.sessionId)
        await write(ports, 'agentSession.cancel', whole ? {} : { turnId: command.runId })
        break
      }
      case 'cancel_queued':
        await write(ports, 'agentSession.queuedMessageDelete', {
          messageId: command.runId.replace(/^queued:/, '')
        })
        break
      case 'approve':
      case 'answer':
        await respond(chat, ports, command)
    }
    return { id: command.id, ok: true, error: '' }
  } catch (error) {
    return {
      id: command.id,
      ok: false,
      error: error instanceof Refused ? error.message : 'That did not go through.'
    }
  }
}
