// A bot's Assistant chat: a separate chat beside its Home chats and Floor leads. It answers, looks up,
// hands work over and keeps track of it, and it can do nothing else: Orca holds the tool list, the
// model's words do not. This file is the one place that list and the chat's places are named, so the
// launch lock, the server's refusals and the tests all read the same names.
import type { Bot } from '../bot-types'
import { BOT_ITEM_READ_METHOD_NAMES, BOT_ITEM_WRITE_METHOD_NAMES } from './bot-items'
import { folderWorkspaceKey } from '../workspace/identity/workspace-scope'

export const BOT_ASSISTANT_CHAT_NAME = 'Assistant'

/** Workers the Assistant may have running at once on this computer, until its owner changes it. */
export const ASSISTANT_DEFAULT_MAX_WORKERS = 10
export const ASSISTANT_MAX_WORKERS_LIMIT = 100

export type BotAssistantPlace = NonNullable<Bot['assistantChat']>
type AssistantBot = Partial<Pick<Bot, 'assistantChat'>>

/** The MCP server the Assistant's tools come from. Its tools are a filtered copy of Orca Control's. */
export const ASSISTANT_MCP_SERVER = 'orca-control'
/** Set in the MCP server's environment: it registers only the Assistant's tools. */
export const ASSISTANT_TOOL_SET_ENV = 'ORCA_CONTROL_TOOL_SET'
export const ASSISTANT_TOOL_SET = 'assistant'
/** Set in the same environment: the key `assistant_chat_access` sends back to the host. */
export const ASSISTANT_TOOL_KEY_ENV = 'ORCA_ASSISTANT_TOOL_KEY'

/** The Assistant's own tools, answered by the host (`bots.assistant.tool`), never by a command. */
export const ASSISTANT_OWN_TOOLS = [
  'assistant_live',
  'assistant_answer',
  'assistant_undo',
  'assistant_decide',
  'assistant_instances',
  'assistant_new_instance',
  'assistant_give',
  'assistant_chats',
  'assistant_chat_access'
] as const

/**
 * Everything the Assistant may call, and nothing else. Look up: items, chats, workers, asks, mail.
 * Make or change an item. Start, read and stop a worker. Tell a worker, or pass work to a bot, a Home
 * chat or a Floor lead, with `send_handoff`. Answer a handoff. No shell, no files, no browser, no
 * connectors, no skills, no approvals: a worker's approval is the owner's alone.
 */
export const ASSISTANT_ORCA_TOOLS = [
  'list_bot_work',
  'list_workers',
  'show_worker',
  'read_worker',
  'list_items',
  'show_item',
  'list_all_bot_items',
  'list_bot_chats',
  'list_bot_asks',
  'list_bots',
  'check_mail',
  'add_item',
  'update_item',
  'comment_on_item',
  'link_item',
  'complete_item',
  'cancel_item',
  'start_worker',
  'stop_worker',
  'send_handoff',
  'reply_to_handoff'
] as const

export const ASSISTANT_TOOLS: readonly string[] = [...ASSISTANT_ORCA_TOOLS, ...ASSISTANT_OWN_TOOLS]

const MCP_PREFIX = `mcp__${ASSISTANT_MCP_SERVER}__`
/** The names a Claude session sees for those tools. */
export const ASSISTANT_CLAUDE_TOOL_NAMES: readonly string[] = ASSISTANT_TOOLS.map(
  (name) => `${MCP_PREFIX}${name}`
)

/**
 * The host methods the Assistant's tools reach, and the only ones a call from the Assistant's own
 * session may make. A call that names the Assistant's session and any other method is refused on the
 * host, whatever tool made it. (Plumbing the MCP server itself needs is here too.)
 */
export const ASSISTANT_RPC_METHODS: ReadonlySet<string> = new Set([
  ...BOT_ITEM_READ_METHOD_NAMES,
  ...BOT_ITEM_WRITE_METHOD_NAMES,
  'bots.items.overview',
  'bots.asks',
  'bots.chats',
  'bots.roster',
  'bots.work.list',
  'bots.assistant.tool',
  'orchestration.runCurrent',
  'orchestration.workerList',
  'orchestration.workerRead',
  'orchestration.workerShow',
  'orchestration.workerStart',
  'orchestration.workerStop',
  'orchestration.check',
  'orchestration.inbox',
  'orchestration.send',
  'orchestration.reply',
  'status.get',
  'agentSession.toolCaller'
])

export const ASSISTANT_REFUSAL =
  'The Assistant can only answer, look up, hand work over and tell a worker. Hand this over as work instead.'

export type AssistantToolDecision = { decision: 'allow' } | { decision: 'deny'; reason: string }

/** The one answer to "may the Assistant call this tool": an exact name from its list, else no. Shells,
 *  editors, the browser, web, skills, slash commands, subagents, other MCP servers and any tool added
 *  later are all refused by default. */
export function assistantToolDecision(toolName: string): AssistantToolDecision {
  return ASSISTANT_CLAUDE_TOOL_NAMES.includes(toolName)
    ? { decision: 'allow' }
    : { decision: 'deny', reason: `${ASSISTANT_REFUSAL} (${toolName} is not one of its tools.)` }
}

/** v1: an Assistant belongs to the owner's one Lead Bot, found by its exact name. */
export function isLeadBotName(name: string): boolean {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase() === 'lead bot'
}

export function isBotAssistantWorkspace(
  bot: AssistantBot,
  workspaceId: string | null | undefined
): boolean {
  return Boolean(
    bot.assistantChat &&
    workspaceId &&
    workspaceId === folderWorkspaceKey(bot.assistantChat.folderWorkspaceId)
  )
}

/** `canonical` maps a session to the root of its /clear lineage: a cleared Assistant is still the
 *  Assistant. Without it the ids are compared as they are. */
export function isBotAssistantSession(
  bot: AssistantBot,
  sessionId: string | null | undefined,
  canonical: (sessionId: string) => string = (id) => id
): boolean {
  return Boolean(
    bot.assistantChat &&
    sessionId &&
    canonical(bot.assistantChat.sessionId) === canonical(sessionId)
  )
}

/** The Assistant's place, when the chat given is it. */
export function botAssistantFolder(bot: AssistantBot, sessionId: string): string | undefined {
  return isBotAssistantSession(bot, sessionId) ? bot.assistantChat?.folderWorkspaceId : undefined
}

/** What the Assistant's switch and limit are in Settings. Off until the owner turns it on. */
export type AssistantChatSettings = {
  enabled: boolean
  maxWorkers: number
  livePlaces: string[]
  /** For the real test only: a chat whose folder lies inside one of these is held like a tree worker, with the
   *  switch off for everyone else. Empty (the default) means unused. */
  holdTestFolders: string[]
  /** The extra check on the chats the Assistant starts: they ask, and Orca holds risky steps. Off (the
   *  default) means they start in Full access with no check. Set in the file; there is no button. */
  holdJobs: boolean
}

function folderList(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .filter((place): place is string => typeof place === 'string' && place.trim().length > 0)
        .map((place) => place.trim())
        .slice(0, 20)
    : []
}

export function assistantChatSettings(
  stored:
    | {
        enabled?: unknown
        maxWorkers?: unknown
        livePlaces?: unknown
        holdTestFolders?: unknown
        holdJobs?: unknown
      }
    | null
    | undefined
): AssistantChatSettings {
  const max = stored?.maxWorkers
  return {
    enabled: stored?.enabled === true,
    maxWorkers:
      typeof max === 'number' &&
      Number.isInteger(max) &&
      max >= 1 &&
      max <= ASSISTANT_MAX_WORKERS_LIMIT
        ? max
        : ASSISTANT_DEFAULT_MAX_WORKERS,
    // Folders on this computer that are live, named by the owner in the file; the hold guards them.
    livePlaces: Array.isArray(stored?.livePlaces)
      ? stored.livePlaces
          .filter((place): place is string => typeof place === 'string' && place.trim().length > 0)
          .map((place) => place.trim())
          .slice(0, 100)
      : [],
    holdTestFolders: folderList(stored?.holdTestFolders),
    holdJobs: stored?.holdJobs === true
  }
}
