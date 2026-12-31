// The Assistant's hold: which tool calls of its tree's workers wait for the owner's yes. A pure
// function over the call: no disk, no network. Orca asks the owner for what goes live, goes public,
// costs money, deletes, or reaches a person; it does not stop ordinary work (step 3 of the plan).
//
// This is a strong stop, not a wall: a compiled program, or a script that builds its command in
// pieces, is not seen.
import { analyzeCommandLine } from './assistant-hold/analyze'
import type { TempDirs } from './assistant-hold/full-access-temp'
import { fullAccessToolHold } from './assistant-hold/full-access-tools'
import { mcpHold, type McpFacts } from './assistant-hold/mcp'
import { livePlaceOf, type PathFacts } from './assistant-hold/paths'
import { type HoldContext, type HoldDecision, type HoldKind, hold } from './assistant-hold/types'

export { ASSISTANT_SAFE_MCP_TOOLS } from './assistant-hold/mcp'
export type { HoldDecision, HoldKind } from './assistant-hold/types'

export type AssistantHoldInput = {
  /** The tool's name as Claude calls it: `Bash`, `Write`, `mcp__orca-control__list_items`. */
  tool: string
  input: unknown
  /** The folder the call runs in. */
  cwd: string
  /** Folders Orca made for this very worker: a delete inside them is its own business. */
  ownFolders: readonly string[]
  /** Folders that are live: a write into them waits for the owner. */
  livePlaces: readonly string[]
  /** The text of a file for a script the call runs; null when it cannot be read. */
  readText?: ((path: string) => string | null) | undefined
  /** Resolves links on the real disk. Absent in tests. */
  realPath?: ((path: string) => string) | undefined
  /** The owner's own bots, lower case, so a handoff to one of them is not "to another person". */
  ownBots?: readonly string[] | undefined
  /** The owner chose Full access for the Assistant: ordinary and unreadable work runs, and only a
   *  recognised step (publish, live change, delete elsewhere, payment, message, secrets,
   *  permissions) waits. */
  fullAccess?: boolean | undefined
  /** The temp variables the job's programs see; in Full access they are read in its commands. */
  tempDirs?: TempDirs | undefined
}

const GO_TOOLS = new Set([
  'Read',
  'Glob',
  'Grep',
  'LS',
  'TodoWrite',
  'Task',
  'Agent',
  'ToolSearch',
  'BashOutput',
  'WebFetch',
  'WebSearch',
  'NotebookRead',
  'TaskOutput',
  'TaskList',
  'TaskGet',
  'TaskCreate',
  'TaskUpdate',
  'EnterPlanMode',
  'ExitPlanMode'
])
const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])
const SHELL_TOOLS = new Set(['Bash', 'PowerShell', 'Shell', 'Cmd'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const record = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {})
const text = (value: unknown): string => (typeof value === 'string' ? value : '')

const GO: HoldDecision = { act: 'go' }

export function assistantHold(call: AssistantHoldInput): HoldDecision {
  try {
    return decide(call)
  } catch {
    // A check that fails never lets the call through.
    return { act: 'hold', kind: 'unknown', say: 'Orca could not check this call, so it asks first' }
  }
}

function decide(call: AssistantHoldInput): HoldDecision {
  const { tool } = call
  const input = record(call.input)
  const facts: PathFacts = {
    cwd: call.cwd,
    ownFolders: call.ownFolders,
    livePlaces: call.livePlaces,
    realPath: call.realPath
  }
  if (call.fullAccess) {
    const context: HoldContext = {
      ...facts,
      readText: call.readText ?? (() => null),
      depth: 0,
      inScript: false,
      startedHere: false,
      fullAccess: true,
      tempDirs: call.tempDirs,
      shTemp: tool === 'PowerShell' ? undefined : (call.tempDirs?.tmp ?? call.tempDirs?.temp)
    }
    return asDecision(fullAccessToolHold(tool, input, context, { ownBots: call.ownBots }))
  }
  if (GO_TOOLS.has(tool)) {
    return GO
  }
  if (WRITE_TOOLS.has(tool)) {
    const path = text(input.file_path) || text(input.notebook_path) || text(input.path)
    const place = path ? livePlaceOf(path, facts) : null
    return place === null
      ? GO
      : asDecision(hold('live', `Change ${path} (in ${place}, which is live)`))
  }
  if (SHELL_TOOLS.has(tool)) {
    const command = text(input.command)
    const context: HoldContext = {
      ...facts,
      readText: call.readText ?? (() => null),
      depth: 0,
      inScript: false,
      startedHere: false
    }
    return asDecision(command ? analyzeCommandLine(command, context) : null)
  }
  if (tool.startsWith('mcp__')) {
    const facts2: McpFacts = { ownBots: call.ownBots }
    return asDecision(mcpHold(tool, input, facts2))
  }
  return asDecision(hold('unknown', `Use the tool ${tool}`))
}

function asDecision(found: { kind: HoldKind; say: string } | null): HoldDecision {
  return found ? { act: 'hold', kind: found.kind, say: found.say } : GO
}
