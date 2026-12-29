import { describe, expect, it } from 'vitest'
import type {
  AgentJournalItemBody,
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { agentJournalSubmissionKey } from '../../../../shared/agent-session/journal/agent-session-journal-item-key'
import {
  EMPTY_STRUCTURED_AGENT_SESSION,
  type StructuredAgentSessionState
} from '../../../../shared/agent-session/view/live-read/structured-agent-session-reducer'
import { chatVoiceRequests, singleApprovalOption } from './chat-voice-approvals'
import { chatVoiceRuns } from './chat-voice-snapshot'

let sequence = 0
function item(
  itemId: string,
  body: Record<string, unknown>,
  turn?: string
): AgentJournalRenderItem {
  sequence += 1
  return {
    itemId,
    revision: 1,
    body: body as unknown as AgentJournalItemBody,
    sequence,
    observedAt: sequence,
    ...(turn ? { turnScope: { kind: 'turn', turnItemId: turn } } : {})
  } as AgentJournalRenderItem
}

function submission(
  clientMessageId: string,
  patch: Partial<AgentJournalSubmission> = {}
): AgentJournalSubmission {
  return {
    clientMessageId,
    fence: 1,
    payloadFingerprint: clientMessageId,
    dispatchState: 'accepted',
    providerItemId: `provider-${clientMessageId}`,
    reason: null,
    submittedAt: 1,
    resolvedAt: 2,
    ...patch
  }
}

const state = (patch: Partial<StructuredAgentSessionState>): StructuredAgentSessionState => ({
  ...EMPTY_STRUCTURED_AGENT_SESSION,
  status: 'ready',
  epoch: 'epoch',
  fence: 1,
  ...patch
})

const turn = (turnId: string, userItemId: string, extra: Record<string, unknown> = {}) => ({
  kind: 'turn',
  turnId,
  userItemId,
  state: 'completed',
  ...extra
})

const reply = (text: string) => ({
  kind: 'message',
  role: 'assistant',
  blocks: [{ type: 'text', text }]
})

describe('chatVoiceRuns', () => {
  it('names each run by the message that was sent, with its reply', () => {
    const runs = chatVoiceRuns(
      state({
        items: [item('t1', turn('turn-1', 'provider-a')), item('r1', reply('All green.'), 't1')],
        submissions: [submission('a')]
      }),
      false
    )
    expect(runs).toEqual([
      expect.objectContaining({
        id: 'turn-1',
        status: 'completed',
        messageId: agentJournalSubmissionKey('a'),
        result: 'All green.'
      })
    ])
  })

  it('carries a message steered over into the turn that answers it', () => {
    const runs = chatVoiceRuns(
      state({
        items: [
          item('t1', turn('turn-1', 'provider-a', { steered: true })),
          item('t2', turn('turn-2', 'provider-b', { state: 'running' }))
        ],
        submissions: [submission('a'), submission('b')]
      }),
      false
    )
    expect(runs.map((run) => [run.id, run.status, run.messageId])).toEqual([
      ['turn-2', 'running', agentJournalSubmissionKey('a')],
      ['turn-2', 'running', agentJournalSubmissionKey('b')]
    ])
  })

  it('shows a queued message as waiting and a refused one as failed', () => {
    const runs = chatVoiceRuns(
      state({
        queuedMessages: [
          { messageId: 'q', state: 'queued' }
        ] as unknown as StructuredAgentSessionState['queuedMessages'],
        submissions: [
          submission('x', { dispatchState: 'rejected', providerItemId: null, reason: 'Too long.' })
        ]
      }),
      false
    )
    expect(runs.map((run) => [run.status, run.messageId])).toEqual([
      ['queued', agentJournalSubmissionKey('q')],
      ['failed', agentJournalSubmissionKey('x')]
    ])
  })

  // Recorded in a made-up chat (a job sent while another ran waits as a card, and its turn comes under a message key of its own):
  // the turn names the key the voice knows, the card's.
  it('names the turn of a queued message by the card it came from, and shows the card no more', () => {
    const runs = chatVoiceRuns(
      state({
        items: [
          item('t1', turn('turn-1', 'provider-a')),
          item('r1', reply('The fruits are done.'), 't1'),
          item('t2', turn('turn-2', 'provider-b2')),
          item('r2', reply('The water note is done.'), 't2')
        ],
        queuedMessages: [
          { messageId: 'b', state: 'dispatched' }
        ] as unknown as StructuredAgentSessionState['queuedMessages'],
        submissions: [
          submission('a'),
          submission('b2', { queuedMessageId: 'b' })
        ]
      }),
      false
    )
    expect(runs.map((run) => [run.id, run.status, run.messageId])).toEqual([
      ['turn-1', 'completed', agentJournalSubmissionKey('a')],
      ['turn-2', 'completed', agentJournalSubmissionKey('b2')],
      ['turn-2', 'completed', agentJournalSubmissionKey('b')]
    ])
  })

  it('still shows a card whose turn has not come as waiting', () => {
    const runs = chatVoiceRuns(
      state({
        items: [item('t1', turn('turn-1', 'provider-a', { state: 'running' }))],
        queuedMessages: [
          { messageId: 'b', state: 'queued' }
        ] as unknown as StructuredAgentSessionState['queuedMessages'],
        submissions: [submission('a')]
      }),
      false
    )
    expect(runs.map((run) => [run.status, run.messageId])).toEqual([
      ['running', agentJournalSubmissionKey('a')],
      ['queued', agentJournalSubmissionKey('b')]
    ])
  })
})

const options = [
  { id: 'yes', label: 'Allow', intent: 'allow_once' },
  { id: 'always', label: 'Always allow', intent: 'allow_always' },
  { id: 'no', label: 'Deny', intent: 'reject_once' }
]

const approval = (detail: string, extra: Record<string, unknown> = {}) =>
  item('p1', {
    kind: 'approval',
    title: 'Run command',
    toolName: 'Bash',
    detail,
    options,
    resolution: { state: 'pending' },
    ...extra
  })

describe('chatVoiceRequests', () => {
  const only = (entry: AgentJournalRenderItem) =>
    chatVoiceRequests(state({ items: [entry] })).approvals[0]

  it('lets the voice allow only a command it can say whole', () => {
    expect(only(approval(JSON.stringify({ command: 'git status' })))).toMatchObject({
      id: 'p1#1',
      kind: 'command',
      detail: 'git status',
      screenOnly: false
    })
  })

  it('leaves the rest to a tap', () => {
    // A plain sentence may be a reason shown in place of the command.
    expect(only(approval('Needs network access'))).toMatchObject({ screenOnly: true })
    expect(
      only(approval(JSON.stringify({ command: 'ls', dangerouslyDisableSandbox: true })))
    ).toMatchObject({ screenOnly: true })
    expect(
      only(approval(JSON.stringify({ command: 'ls' }), { blockedPath: '/etc' }))
    ).toMatchObject({ screenOnly: true })
  })

  it('never picks a standing permission', () => {
    expect(singleApprovalOption(options as never, 'accept')?.id).toBe('yes')
    expect(singleApprovalOption(options as never, 'decline')?.id).toBe('no')
    expect(singleApprovalOption([options[1]] as never, 'accept')).toBeNull()
  })
})
