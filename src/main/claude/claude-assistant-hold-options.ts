// The hold on a tree worker's tool calls (step 4 of the plan): a Claude `PreToolUse` hook that runs
// inside Orca. Before each call it asks `assistantHold`; an ordinary call is let through, a held one
// becomes Orca's own permission question for the owner. An instance holds only in a turn the
// Assistant started, and there it refuses instead of asking: the instance starts a worker for the
// step, and the worker's question reaches the owner. An error in the check refuses.
import type { HookCallback, Options as ClaudeAgentSdkOptions } from '@anthropic-ai/claude-agent-sdk'
import type { AssistantHoldInput } from '../../shared/bots/assistant-hold'
import { assistantHoldWithFiles } from './claude-assistant-hold-files'
import type { AssistantRole } from '../bots/assistant/assistant-tree'

export const INSTANCE_HOLD_REASON =
  "This needs your owner's yes. Start a worker for exactly this step; Orca will ask them."
export const ASK_QUESTION_REASON =
  'Ask your coordinator. A question to the owner goes through the Assistant, not through you.'
export const HOLD_CHECK_FAILED_REASON =
  'Orca could not check this call, so it did not run. Try again, or start a worker for it.'

/** What the check needs from the host, read fresh for each call. */
export type AssistantHoldHost = {
  roleOf: (sessionId: string) => AssistantRole | null
  isAssistantTurn: (sessionId: string) => boolean
  facts: (
    sessionId: string
  ) => Pick<AssistantHoldInput, 'ownFolders' | 'livePlaces' | 'ownBots'> &
    Partial<Pick<AssistantHoldInput, 'readText' | 'realPath'>>
}

/** Where a launch asks for a chat's hold (null when the Assistant does not touch the chat); it may wait
 *  for the launch folder. */
export type SessionHoldSource = (
  sessionId: string,
  launchFolder: () => Promise<string>
) => SessionHold | null | Promise<SessionHold | null>

/** A chat's hold: the hook to launch it with, and whether it is a tree worker right now (then every
 *  question is the owner's alone and Full access cannot answer it). */
export type SessionHold = {
  hook: HookCallback
  isTreeWorker: () => boolean
  /** Known to be a tree worker at launch: its hook must not fail open. */
  atLaunchWorker: boolean
}

const output = (
  decision: 'allow' | 'deny' | 'ask',
  reason?: string
): Awaited<ReturnType<HookCallback>> => ({
  hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    permissionDecision: decision,
    ...(reason ? { permissionDecisionReason: reason } : {})
  }
})

/** The hook. `deny` on any error; `{}` where the hold does not apply. */
export function assistantHoldHook(sessionId: string, host: AssistantHoldHost): HookCallback {
  return async (input) => {
    try {
      if (input.hook_event_name !== 'PreToolUse') {
        return {}
      }
      const role = host.roleOf(sessionId)
      if (role === null || role === 'assistant') {
        return {}
      }
      const instance = role === 'instance'
      if (instance && !host.isAssistantTurn(sessionId)) {
        return {}
      }
      const tool = typeof input.tool_name === 'string' ? input.tool_name : ''
      if (tool === 'ExitPlanMode') {
        return {}
      }
      if (tool === 'AskUserQuestion') {
        return output('deny', ASK_QUESTION_REASON)
      }
      const decision = await assistantHoldWithFiles({
        tool,
        input: input.tool_input,
        cwd: typeof input.cwd === 'string' ? input.cwd : '',
        ...host.facts(sessionId)
      })
      if (decision.act === 'go') {
        return instance ? {} : output('allow')
      }
      return instance ? output('deny', INSTANCE_HOLD_REASON) : output('ask', decision.say)
    } catch {
      return output('deny', HOLD_CHECK_FAILED_REASON)
    }
  }
}

export type ClaudeAssistantHoldOptions = Pick<ClaudeAgentSdkOptions, 'hooks'>

/** The hook as launch options. `onFailure: 'block'` only for a known tree worker: a Claude Code that
 *  cannot honor it refuses the session, which must never happen to the owner's own Home chat. */
export function claudeAssistantHoldOptions(hold: SessionHold): ClaudeAssistantHoldOptions {
  return {
    hooks: {
      PreToolUse: [
        { hooks: [hold.hook], ...(hold.atLaunchWorker ? { onFailure: 'block' as const } : {}) }
      ]
    }
  }
}

export function sessionHold(
  sessionId: string,
  host: AssistantHoldHost,
  atLaunchWorker: boolean
): SessionHold {
  return {
    hook: assistantHoldHook(sessionId, host),
    isTreeWorker: () => host.roleOf(sessionId) === 'worker',
    atLaunchWorker
  }
}
