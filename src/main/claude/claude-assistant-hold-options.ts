// The hold on a tree worker's tool calls (step 4 of the plan): a Claude `PreToolUse` hook that runs
// inside Orca. Before each call it asks `assistantHold`; an ordinary call is let through, a held one
// becomes Orca's own permission question for the owner. An instance holds only in a turn the
// Assistant started, and there it refuses instead of asking: the instance starts a worker for the
// step, and the worker's question reaches the owner. An error in the check refuses.
import type { HookCallback, Options as ClaudeAgentSdkOptions } from '@anthropic-ai/claude-agent-sdk'
import { promises as fsp } from 'node:fs'
import type { AssistantHoldInput } from '../../shared/bots/assistant-hold'
import { type Made, madeBy } from '../../shared/bots/assistant-hold/full-access-folders'
import { assistantHoldWithFiles, readTextForHold } from './claude-assistant-hold-files'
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
    Partial<Pick<AssistantHoldInput, 'readText' | 'realPath' | 'fullAccess' | 'tempDirs'>>
  /** Remembers folders a job is about to make, so it may tidy them up without asking. */
  madeFolders?: (sessionId: string, folders: readonly string[]) => void
  /** Claude's own scratch folders, its own to tidy in Full access. */
  scratchFolders?: (claudeSessionId: string) => Promise<string[]>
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
  /** Whether this very call passed the check while the owner's Full access still stands: Claude's
   *  own question about it is then answered too. */
  passedInFullAccess?: (toolUseId: string) => boolean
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

const MAX_PASSED = 500

/** The files and folders this call makes, looked for before it runs. */
async function beingMade(
  call: { tool: string; input: unknown; cwd: string },
  { livePlaces, tempDirs }: Pick<AssistantHoldInput, 'livePlaces' | 'tempDirs'>
): Promise<Made> {
  const asked = new Set<string>()
  const texts = new Map<string, string | null>()
  const present = new Set<string>()
  const ask = (): Made =>
    madeBy({
      ...call,
      livePlaces,
      tempDirs,
      exists: (path) => {
        asked.add(path)
        return present.has(path)
      },
      readText: (path) => {
        if (!texts.has(path)) {
          texts.set(path, null)
        }
        return texts.get(path) ?? null
      }
    })
  ask()
  await Promise.all([...texts.keys()].map(async (p) => texts.set(p, await readTextForHold(p))))
  // Each round learns which of the folders asked about are there, and asks one level further.
  for (let round = 0; round < 12; round += 1) {
    const before = asked.size
    ask()
    await Promise.all(
      [...asked].map(async (path) => {
        try {
          await fsp.stat(path)
          present.add(path)
        } catch {
          // Not there yet.
        }
      })
    )
    if (asked.size === before && round > 0) {
      break
    }
  }
  return ask()
}

/** The hook. `deny` on any error; `{}` where the hold does not apply. */
export function assistantHoldHook(
  sessionId: string,
  host: AssistantHoldHost,
  passed = new Set<string>()
): HookCallback {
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
      const facts = host.facts(sessionId)
      const call = {
        tool,
        input: input.tool_input,
        cwd: typeof input.cwd === 'string' ? input.cwd : ''
      }
      const made = facts.fullAccess ? await beingMade(call, facts) : { keep: [], once: [] }
      const scratch = facts.fullAccess ? await host.scratchFolders?.(input.session_id) : undefined
      const decision = await assistantHoldWithFiles({
        ...call,
        ...facts,
        ownFolders: [...facts.ownFolders, ...(scratch ?? []), ...made.keep, ...made.once]
      })
      if (decision.act === 'go') {
        host.madeFolders?.(sessionId, made.keep)
        if (facts.fullAccess && typeof input.tool_use_id === 'string') {
          passed.add(input.tool_use_id)
          if (passed.size > MAX_PASSED) {
            passed.delete(passed.values().next().value!)
          }
        }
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
  const passed = new Set<string>()
  return {
    hook: assistantHoldHook(sessionId, host, passed),
    isTreeWorker: () => host.roleOf(sessionId) === 'worker',
    passedInFullAccess: (toolUseId) =>
      passed.has(toolUseId) && host.facts(sessionId).fullAccess === true,
    atLaunchWorker
  }
}
