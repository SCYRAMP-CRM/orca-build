import { beforeEach, describe, expect, it } from 'vitest'
import type { AgentMessageSource } from '../../../shared/agent-session/journal/agent-session-message-source'
import { BOT_ITEM_MAIL_SENDER } from '../../../shared/bots/bot-item-mail-sender'
import {
  type TurnMessage,
  assistantChatMessage,
  assistantTurnEnded,
  assistantTurnHandedOver,
  isAssistantTurn,
  isQuietAssistantTurn,
  resetAssistantTurns
} from './assistant-instance-turn'
import type { AssistantRole } from './assistant-tree'

const ROLES: Record<string, AssistantRole> = {
  'assistant-id': 'assistant',
  'worker-id': 'worker',
  'instance-2': 'instance'
}
const ctx = (open: boolean) => ({
  roleOf: (id: string) => ROLES[id] ?? null,
  hasOpenJob: () => open
})

const sender = (orcaSessionId: string | null) => ({
  party: {
    address: `orca_session_id:${orcaSessionId}`,
    terminalHandle: null,
    paneKey: null,
    orcaSessionId
  },
  name: 'x'
})
const agent = (...ids: (string | null)[]): AgentMessageSource =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test shape
  ({
    kind: 'agent',
    senders: ids.map(sender),
    orchestration: null
  }) as unknown as AgentMessageSource
const mail = (from: string, ...ids: string[]): AgentMessageSource =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test shape
  ({
    kind: 'agent',
    senders: ids.map(sender),
    orchestration: {
      message: 'mail-notice',
      mailbox: 'm',
      dispatchId: null,
      messages: [{ messageId: '1', runId: 'r', from }]
    }
  }) as unknown as AgentMessageSource

const S = 'home-2'
beforeEach(() => resetAssistantTurns())
const turn = (message: TurnMessage | null | undefined, open = false) => {
  assistantTurnHandedOver(S, message, ctx(open))
  return isAssistantTurn(S)
}
const withOrchestration = (from: AgentMessageSource): AgentMessageSource => ({
  ...from,
  orchestration: { message: 'task', runId: 'r', taskId: 't', dispatchId: 'd' }
})

describe('whose turn it is in an instance', () => {
  it('a person typing is not the Assistant’s turn, even with a job open', () => {
    expect(turn({}, true)).toBe(false)
  })
  it('mail from the Assistant is', () => {
    expect(turn({ from: mail('assistant-id', 'assistant-id') })).toBe(true)
  })
  it('mail from a tree worker is; from a free or unrelated chat is not', () => {
    expect(turn({ from: mail('x', 'worker-id') })).toBe(true)
    assistantTurnEnded(S)
    expect(turn({ from: mail('x', 'stranger') }, true)).toBe(false)
    assistantTurnEnded(S)
    expect(turn({ from: withOrchestration(agent('stranger')) }, true)).toBe(false)
  })
  it('another instance’s mail is other mail', () => {
    expect(turn({ from: mail('x', 'instance-2') }, true)).toBe(false)
  })
  it('Orca’s item mail counts only while the instance has an open job', () => {
    expect(turn({ from: mail(BOT_ITEM_MAIL_SENDER) }, true)).toBe(true)
    assistantTurnEnded(S)
    expect(turn({ from: mail(BOT_ITEM_MAIL_SENDER) }, false)).toBe(false)
  })
  it('an automation or connector message is not', () => {
    expect(turn({ origin: 'automation-run' }, true)).toBe(false)
    assistantTurnEnded(S)
    expect(turn({ origin: 'connector' }, true)).toBe(false)
  })
  it('a message that cannot be read counts only with an open job', () => {
    expect(turn(null, true)).toBe(true)
    assistantTurnEnded(S)
    expect(turn(undefined, false)).toBe(false)
    assistantTurnEnded(S)
    expect(turn({ from: agent() }, true)).toBe(true)
    assistantTurnEnded(S)
    expect(turn({ from: { kind: 'agent', senders: [], orchestration: null } }, false)).toBe(false)
  })
  it('once the Assistant’s, a person’s message joining the turn does not undo it', () => {
    expect(turn({ from: mail('assistant-id', 'assistant-id') })).toBe(true)
    expect(turn({})).toBe(true)
  })
  it('a person’s turn becomes the Assistant’s when the Assistant’s mail joins it', () => {
    expect(turn({})).toBe(false)
    expect(turn({ from: mail('assistant-id', 'assistant-id') })).toBe(true)
  })
  it('the turn ending clears it, and other chats are separate', () => {
    expect(turn({ from: mail('assistant-id', 'assistant-id') })).toBe(true)
    assistantTurnEnded(S)
    expect(isAssistantTurn(S)).toBe(false)
    expect(isAssistantTurn('other')).toBe(false)
  })
})

describe('the Assistant chat’s own turns', () => {
  it('a turn started by a worker’s mail ends quietly; a message the owner typed makes it ordinary', () => {
    assistantChatMessage('a1', { from: mail('x', 'worker-id') })
    expect(isQuietAssistantTurn('a1')).toBe(true)
    assistantChatMessage('a1', {})
    expect(isQuietAssistantTurn('a1')).toBe(false)
  })
  it('Orca’s own messages (a connector, an automation) are not quiet', () => {
    assistantChatMessage('a2', { origin: 'connector' })
    expect(isQuietAssistantTurn('a2')).toBe(false)
  })
})
