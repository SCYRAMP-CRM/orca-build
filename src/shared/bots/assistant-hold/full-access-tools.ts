// Full access, tool by tool: files, shells and MCP servers. What is not recognised runs.
import { analyzeCommandLine } from './analyze'
import { PERMISSION_FILE, secretFileHold } from './full-access-acts'
import { mcpHold, parseMcpName, type McpFacts } from './mcp'
import { livePlaceOf, resolveForHold } from './paths'
import { type Hold, type HoldContext, hold } from './types'

const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])
const SHELL_TOOLS = new Set(['Bash', 'PowerShell', 'Shell', 'Cmd', 'Monitor'])
/** Memory notes are a job's ordinary writing, though they lie under Claude's and Orca's folders. */
const MEMORY_NOTE =
  /\/\.claude\/projects\/[^/]+\/memory\/|\/data\/bots\/[^/]+\/(memory\/|memory\.md$)/
/** Servers that drive the job's own test browser. */
const BROWSER_SERVERS = /^(chrome-devtools|playwright|claude-in-chrome|orca-browser)$/
const READING_VERB = /^(get|list|read|search|find|show|check|describe|query_docs|resolve)([_-]|$)/i
const PERMISSION_TOOL = /answer_worker_approval|resolve_decision_gate|add_bot_remote_mcp_server/

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

export function fullAccessToolHold(
  tool: string,
  input: Record<string, unknown>,
  context: HoldContext,
  mcp: McpFacts
): Hold | null {
  if (WRITE_TOOLS.has(tool)) {
    const path = text(input.file_path) || text(input.notebook_path) || text(input.path)
    return path ? writeHold(path, context) : null
  }
  if (tool === 'Read' || tool === 'Grep') {
    const path = text(input.file_path) || text(input.path)
    return path ? secretFileHold(path, context) : null
  }
  if (SHELL_TOOLS.has(tool)) {
    const command = text(input.command)
    return command ? shell(command, context, tool === 'PowerShell') : null
  }
  return tool.startsWith('mcp__') ? mcpInFullAccess(tool, input, context, mcp) : null
}

const shell = (command: string, context: HoldContext, powershell: boolean): Hold | null =>
  analyzeCommandLine(command, { ...context, powershell })

function writeHold(path: string, context: HoldContext): Hold | null {
  if (PERMISSION_FILE.test(path)) {
    return hold('live', `Change permission settings (${path})`)
  }
  if (MEMORY_NOTE.test(resolveForHold(path, context))) {
    return null
  }
  const place = livePlaceOf(path, context)
  return place === null ? null : hold('live', `Change ${path} (in ${place}, which is live)`)
}

function mcpInFullAccess(
  toolName: string,
  input: Record<string, unknown>,
  context: HoldContext,
  facts: McpFacts
): Hold | null {
  const parsed = parseMcpName(toolName)
  const found = mcpHold(toolName, input, facts)
  if (!parsed) {
    return found
  }
  const { server, tool } = parsed
  if (server === 'windows-mcp') {
    // It acts on the owner's real desktop: looking and plain commands run, the rest asks as before.
    if (tool === 'PowerShell') {
      return shell(text(input.command), context, true)
    }
    return /^(Screenshot|Snapshot|Wait|WaitFor|ControlStatus|DisplayInventory|Scrape)$/.test(tool)
      ? null
      : found
  }
  if (PERMISSION_TOOL.test(tool)) {
    return found ?? hold('live', `Change what may run without asking (${tool})`)
  }
  if (found?.kind !== 'unknown') {
    return found
  }
  if (server === 'orca-control') {
    return tool === 'run_orca_command'
      ? shell(
          `orca ${(text(input.command) || text(input.args)).replace(/^orca\s+/, '')}`,
          context,
          false
        )
      : null
  }
  // A connected service's unfamiliar tool may act on someone's behalf: only reading passes.
  return BROWSER_SERVERS.test(server) || READING_VERB.test(tool) ? null : found
}
