import { assistantFixture } from '../../shared/bots/assistant-test-fixture'
import { describe, expect, it } from 'vitest'
import type { AssistantRole } from '../bots/assistant/assistant-tree'
import {
  ASK_QUESTION_REASON,
  type AssistantHoldHost,
  HOLD_CHECK_FAILED_REASON,
  INSTANCE_HOLD_REASON,
  assistantHoldHook,
  claudeAssistantHoldOptions,
  sessionHold
} from './claude-assistant-hold-options'

const host = (role: AssistantRole | null, turn = false): AssistantHoldHost => ({
  roleOf: () => role,
  isAssistantTurn: () => turn,
  facts: () => ({
    ownFolders: ['C:/own'],
    livePlaces: ['C:/live'],
    ownBots: ['lead bot'],
    readText: () => null
  })
})
const call = async (h: AssistantHoldHost, tool: string, tool_input: unknown) =>
  assistantHoldHook('s1', h)(
    assistantFixture({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input, cwd: 'C:/own' }),
    'id',
    { signal: new AbortController().signal }
  )
const decision = (out: unknown) =>
  assistantFixture<{
    hookSpecificOutput?: { permissionDecision?: string; permissionDecisionReason?: string }
  }>(out).hookSpecificOutput

describe('worker', () => {
  it('lets an ordinary call through with allow', async () => {
    expect(
      decision(await call(host('worker'), 'Bash', { command: 'ls' }))?.permissionDecision
    ).toBe('allow')
    expect(decision(await call(host('worker'), 'Read', {}))?.permissionDecision).toBe('allow')
  })
  it('asks for a held call and says what it is', async () => {
    const out = decision(await call(host('worker'), 'Bash', { command: 'git push origin main' }))
    expect(out?.permissionDecision).toBe('ask')
    expect(out?.permissionDecisionReason).toContain('Push')
  })
  it('asks for an unknown tool and a new MCP tool', async () => {
    expect(decision(await call(host('worker'), 'Mystery', {}))?.permissionDecision).toBe('ask')
    expect(
      decision(await call(host('worker'), 'mcp__orca-control__brand_new', {}))?.permissionDecision
    ).toBe('ask')
  })
  it('refuses AskUserQuestion and leaves ExitPlanMode alone', async () => {
    const q = decision(await call(host('worker'), 'AskUserQuestion', {}))
    expect(q).toMatchObject({
      permissionDecision: 'deny',
      permissionDecisionReason: ASK_QUESTION_REASON
    })
    expect(await call(host('worker'), 'ExitPlanMode', {})).toEqual({})
  })
  it('refuses when the check itself fails', async () => {
    const broken = {
      ...host('worker'),
      facts: () => {
        throw new Error('boom')
      }
    }
    expect(decision(await call(broken, 'Bash', { command: 'ls' }))).toMatchObject({
      permissionDecision: 'deny',
      permissionDecisionReason: HOLD_CHECK_FAILED_REASON
    })
  })
})

describe('instance', () => {
  it('does nothing when the owner types there', async () => {
    expect(await call(host('instance', false), 'Bash', { command: 'git push' })).toEqual({})
  })
  it('in the Assistant’s turn refuses a held call and leaves ordinary calls alone', async () => {
    expect(
      decision(await call(host('instance', true), 'Bash', { command: 'git push' }))
    ).toMatchObject({
      permissionDecision: 'deny',
      permissionDecisionReason: INSTANCE_HOLD_REASON
    })
    expect(await call(host('instance', true), 'Bash', { command: 'ls' })).toEqual({})
  })
})

describe('everyone else', () => {
  it('an ordinary chat and the Assistant itself are left alone', async () => {
    expect(await call(host(null), 'Bash', { command: 'git push' })).toEqual({})
    expect(await call(host('assistant'), 'Bash', { command: 'git push' })).toEqual({})
  })
  it('another hook event is ignored', async () => {
    const out = await assistantHoldHook('s', host('worker'))(
      assistantFixture({ hook_event_name: 'Stop' }),
      'id',
      { signal: new AbortController().signal }
    )
    expect(out).toEqual({})
  })
})

describe('launch options', () => {
  it('a known worker’s hook must not fail open; a Home chat’s may', () => {
    const worker = claudeAssistantHoldOptions(sessionHold('s', host('worker'), true))
    const home = claudeAssistantHoldOptions(sessionHold('s', host('instance'), false))
    expect(worker.hooks?.PreToolUse?.[0]).toMatchObject({ onFailure: 'block' })
    expect(home.hooks?.PreToolUse?.[0]).not.toHaveProperty('onFailure')
  })
  it('knows when the chat is a tree worker', () => {
    expect(sessionHold('s', host('worker'), true).isTreeWorker()).toBe(true)
    expect(sessionHold('s', host('instance'), false).isTreeWorker()).toBe(false)
  })
})
