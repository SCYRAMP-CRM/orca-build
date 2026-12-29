import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type {
  AgentJournalItemBody,
  AgentJournalRenderItem
} from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { EMPTY_STRUCTURED_AGENT_SESSION } from '../../../../shared/agent-session/view/live-read/structured-agent-session-reducer'
import { structuredAgentSessionPayloadFingerprint } from '../../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { CancelParams } from '../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-core-params'
import {
  chatHoldsRequest,
  commandWrite,
  newOperationId,
  readVoiceChat,
  sendWrite,
  type PcRead
} from './chat-voice-pc'

const CHAT_ID = 'ddebf123-1e74-4856-80a3-50a7a2405b36'
const options = [
  { id: 'yes', label: 'Allow', intent: 'allow_once' },
  { id: 'always', label: 'Always allow', intent: 'allow_always' },
  { id: 'no', label: 'Deny', intent: 'reject_once' }
]
function approval(revision = 1): AgentJournalRenderItem {
  return {
    itemId: 'p1',
    revision,
    sequence: 1,
    observedAt: 1,
    body: {
      kind: 'approval',
      title: 'Run command',
      toolName: 'Bash',
      detail: JSON.stringify({ command: 'git status' }),
      options,
      resolution: { state: 'pending' }
    } as unknown as AgentJournalItemBody
  } as AgentJournalRenderItem
}
const read = (items: AgentJournalRenderItem[], fence: number | null = 9): PcRead => ({
  snapshot: {} as never,
  fence,
  state: { ...EMPTY_STRUCTURED_AGENT_SESSION, status: 'ready', epoch: 'e', fence, items }
})

describe('what the chat bridge writes', () => {
  it('allows only the request that is the chat’s current one, by its id and revision', () => {
    const current = commandWrite(
      { op: 'approve', requestId: 'p1#1', decision: 'accept' },
      read([approval(1)]),
      's',
      'op-1'
    )
    expect(current).toMatchObject({ method: 'agentSession.respondToApproval' })
    // A request that changed (new revision) or is gone is refused: an old yes can never reach it.
    for (const stale of ['p1#2', 'p0#1']) {
      expect(
        commandWrite(
          { op: 'approve', requestId: stale, decision: 'accept' },
          read([approval(1)]),
          's',
          'op-2'
        )
      ).toEqual({
        refused: 'That request changed or is already answered.'
      })
    }
    expect(
      commandWrite({ op: 'approve', requestId: 'p1#1', decision: 'accept' }, read([]), 's', 'op-3')
    ).toHaveProperty('refused')
  })

  it('picks the one-time option, never a standing permission, and uses the chat’s own fence and fingerprint', () => {
    const write = commandWrite(
      { op: 'approve', requestId: 'p1#1', decision: 'accept' },
      read([approval()], 9),
      'sess',
      'op-1'
    )
    if ('refused' in write) {
      throw new Error(write.refused)
    }
    const params = write.params as {
      envelope: Record<string, unknown>
      optionId: string
      itemId: string
      expectedRevision: number
    }
    expect(params.optionId).toBe('yes')
    expect(params.envelope).toMatchObject({
      sessionId: 'sess',
      clientOperationId: 'op-1',
      expectedRuntimeFence: 9
    })
    expect(params.envelope.payloadFingerprint).toBe(
      structuredAgentSessionPayloadFingerprint({
        method: 'agentSession.respondTo:approval',
        sessionId: 'sess',
        fields: { itemId: 'p1', expectedRevision: 1, optionId: 'yes' }
      })
    )
    const refusing = commandWrite(
      { op: 'approve', requestId: 'p1#1', decision: 'decline' },
      read([approval()]),
      'sess',
      'op-2'
    )
    expect((refusing as unknown as { params: { optionId: string } }).params.optionId).toBe('no')
  })

  it('writes nothing without a fence', () => {
    expect(commandWrite({ op: 'interrupt' }, read([], null), 's', 'op')).toEqual({
      refused: 'The chat is not ready.'
    })
  })

  it('stops the whole chat and deletes a queued message by its own name', () => {
    expect(commandWrite({ op: 'interrupt' }, read([]), 's', 'op')).toMatchObject({
      method: 'agentSession.cancel'
    })
    const queued = commandWrite(
      { op: 'cancel_queued', runId: 'queued:m1' },
      read([]),
      's',
      'op'
    ) as unknown as { params: { messageId: string } }
    expect(queued.params.messageId).toBe('m1')
  })

  it('sends with the operation id as the message’s name, and queues behind a waiting request', () => {
    const write = sendWrite({
      sessionId: 's',
      operationId: 'op-9',
      fence: 4,
      text: 'run the tests',
      queue: true
    })
    expect(write.method).toBe('agentSession.send')
    expect(write.params).toMatchObject({
      envelope: { sessionId: 's', clientOperationId: 'op-9', expectedRuntimeFence: 4 },
      delivery: 'queue-if-active'
    })
    expect(write.messageKey).toContain('op-9')
    expect(chatHoldsRequest(read([approval()]))).toBe(true)
    expect(chatHoldsRequest(read([]))).toBe(false)
  })

  it('reads a chat page into the voice’s report with the chat’s key and the list of chats', () => {
    const result = {
      ok: true,
      page: {
        sessionId: 's',
        epoch: 'e',
        fence: 12,
        direction: 'tail',
        items: [approval()],
        removedItemIds: [],
        submissions: [],
        window: { oldest: null, newest: null, nextCursor: { epoch: 'e', sequence: 1 } },
        hasOlder: false,
        hasNewer: false
      }
    } as never
    const out = readVoiceChat(
      result,
      { title: 'Home 2', agent: 'claude' },
      { key: 'pc:s', chats: [] }
    )
    expect(out.fence).toBe(12)
    expect(out.snapshot).toMatchObject({ key: 'pc:s', title: 'Home 2' })
    expect(out.snapshot.approvals).toHaveLength(1)
  })

  it('still says the chat works when a long job has pushed its own turn off the page', () => {
    const result = {
      ok: true,
      page: {
        sessionId: 's',
        epoch: 'e',
        fence: 12,
        direction: 'tail',
        items: [
          {
            itemId: 'step-90',
            revision: 1,
            sequence: 90,
            observedAt: 90,
            turnScope: { kind: 'turn', turnItemId: 'turn-1' },
            body: {
              kind: 'message',
              role: 'assistant',
              blocks: [{ type: 'text', text: 'Going on.' }]
            }
          }
        ],
        removedItemIds: [],
        submissions: [],
        latestTurn: {
          itemId: 'turn-1',
          observedAt: 1,
          turn: { turnId: 't', userItemId: 'u1', state: 'running' }
        },
        window: { oldest: null, newest: null, nextCursor: { epoch: 'e', sequence: 90 } },
        hasOlder: true,
        hasNewer: false
      }
    } as never
    const { snapshot } = readVoiceChat(
      result,
      { title: 'Home 2', agent: 'claude' },
      { key: 'pc:s', chats: [] }
    )
    expect(snapshot.runs.map((run) => run.status)).toEqual(['running'])
  })

  it('stops one background job, or all of them, the way the app’s own Stop does', () => {
    const one = commandWrite(
      { op: 'stop_background', taskId: 'a1' },
      read([]),
      CHAT_ID,
      newOperationId(randomUUID)
    )
    expect(one).toMatchObject({
      method: 'agentSession.cancel',
      params: { turnId: 'background-tasks', scope: 'background-tasks', taskId: 'a1' }
    })
    const all = commandWrite(
      { op: 'stop_background' },
      read([]),
      CHAT_ID,
      newOperationId(randomUUID)
    )
    expect(all).toMatchObject({ params: { scope: 'background-tasks' } })
    expect((all as { params: object }).params).not.toHaveProperty('taskId')
    // The server's own check takes both.
    for (const write of [one, all]) {
      expect(CancelParams.safeParse((write as { params: object }).params).error).toBeUndefined()
    }
  })
})
