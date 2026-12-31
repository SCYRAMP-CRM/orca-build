// Full access asked for mid-reply: which of the running agent's cards then pass by themselves.
import type { CanUseTool } from '@anthropic-ai/claude-agent-sdk'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const record = { permissionMode: 'full-access', lease: { runtimeFence: 4 } }
vi.mock('../../../native-chat/agent-session-wire/host/structured-agent-session-registry', () => ({
  getStructuredAgentSessionHost: () => ({ deps: { store: { getRecord: () => record } } })
}))

import { endRunningClaudePass, passRunningClaudeReply } from './claude-owner-access-pass'
import { ClaudePromptRegistry } from './claude-prompt-registry'
import { claudeLaunchPermissions } from './claude-structured-inbound-control'

function asks(toolName: string, extra: { inPlan?: boolean; treeWorker?: boolean } = {}) {
  const emit = vi.fn()
  const { canUseTool } = claudeLaunchPermissions(
    {
      sessionId: 's1',
      prompts: new ClaudePromptRegistry(),
      emit,
      inPlan: () => extra.inPlan === true
    },
    {
      options: {},
      providerSessionId: 'p1',
      ...(extra.treeWorker
        ? { hold: { isTreeWorker: () => true, atLaunchWorker: true, hook: async () => ({}) } }
        : {})
    }
  ).handlers
  const options: Parameters<CanUseTool>[2] = {
    signal: new AbortController().signal,
    requestId: 'r1',
    toolUseID: 't1'
  }
  void canUseTool?.(toolName, { command: 'ls' }, options)
  return emit.mock.calls.some(([event]) => event.type === 'prompt')
}

beforeEach(() => {
  record.permissionMode = 'full-access'
  record.lease.runtimeFence = 4
  endRunningClaudePass('s1')
})

describe('the rest of a running reply after Full access was asked for', () => {
  it('asks as before without a pass, and lets an ordinary card through with one', () => {
    expect(asks('Bash')).toBe(true)
    passRunningClaudeReply('s1', 4)
    expect(asks('Bash')).toBe(false)
  })

  it('still asks a question and a plan approval, in plan mode, and on a held job', () => {
    passRunningClaudeReply('s1', 4)
    expect(asks('AskUserQuestion')).toBe(true)
    expect(asks('ExitPlanMode')).toBe(true)
    expect(asks('Bash', { inPlan: true })).toBe(true)
    expect(asks('Bash', { treeWorker: true })).toBe(true)
  })

  it('ends once the chat asks again or runs another agent', () => {
    passRunningClaudeReply('s1', 4)
    record.permissionMode = 'ask'
    expect(asks('Bash')).toBe(true)
    record.permissionMode = 'full-access'
    expect(asks('Bash')).toBe(true)
    passRunningClaudeReply('s1', 4)
    record.lease.runtimeFence = 5
    expect(asks('Bash')).toBe(true)
  })
})
