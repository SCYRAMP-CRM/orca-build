// MCP tools: a call goes only when its exact name is in `ASSISTANT_SAFE_MCP_TOOLS`. A tool added to
// Orca Control later is held until it is added here by name.
import { type Hold, type HoldKind, hold } from './types'

export const ORCA_CONTROL_PREFIX = 'mcp__orca-control__'

const names = (text: string): readonly string[] => text.split(/\s+/).filter(Boolean)

/** Orca Control tools that read, one by one. */
const READS = names(`
  list_all_bot_items list_automation_runs list_automations list_bot_asks list_bot_chats list_bot_connected_services
  list_bot_work list_bots list_decision_gates list_dispatch_tasks list_google_accounts list_google_calendar_events
  list_google_calendars list_google_drive_folder list_items list_jira_assignable_users list_jira_create_fields
  list_jira_issue_comments list_jira_issue_types list_jira_issues list_jira_priorities list_jira_projects list_jira_sites
  list_jira_transitions list_linear_issues list_linear_projects list_linear_team_labels list_linear_team_members
  list_linear_team_states list_linear_teams list_linear_workspaces list_scheduled_slack_posts list_workers
  read_bot_import_file read_gmail read_google_doc read_google_drive_file read_google_sheet read_slack_messages read_worker
  get_bot_import_source get_current_run get_dispatch_brief get_google_calendar_event get_google_setup get_jira_issue
  get_linear_issue get_skill_guide
  show_automation show_bot_import_plan show_bot_import_summary show_item show_worker
  search_gmail search_google_drive search_jira_issues search_linear_issues search_slack_messages
  find_google_calendar_time find_google_contacts find_slack_destination
  check_mail check_slack_channel
  download_gmail_attachment download_google_drive_file download_slack_file
`)
/** Orca Control tools that change only the owner's own items and workers. */
const OWN_WORK = names(`
  add_item update_item comment_on_item link_item complete_item cancel_item
  start_worker stop_worker send_handoff reply_to_handoff finish_worker escalate_worker ask_coordinator
  update_task_progress draft_gmail create_dispatch_task
`)

export const ASSISTANT_SAFE_MCP_TOOLS: ReadonlySet<string> = new Set(
  [...READS, ...OWN_WORK].map((name) => `${ORCA_CONTROL_PREFIX}${name}`)
)

const kindOf = (name: string): HoldKind => {
  if (/(artifact|publish|upload_asset|share_google|anyone)/.test(name)) {
    return 'public'
  }
  if (
    /(send_|post_|reply_as|respond_to|comment|create_jira|create_linear|save_linear|transition_jira|update_jira|update_linear|set_linear|change_linear|attach_linear|react_|pin_|edit_|draft_)/.test(
      name
    ) ||
    /(slack|gmail|calendar|jira|linear)/.test(name)
  ) {
    return 'person'
  }
  if (/(delete|remove|forget|cancel_|unpin|leave_)/.test(name)) {
    return 'delete'
  }
  if (
    /(crm|supabase|neon|database|db_write|deploy|release|automation|create_automation|run_automation|update_automation)/.test(
      name
    )
  ) {
    return 'live'
  }
  if (
    /(click|type|fill|press|navigate|drag|hover|upload|evaluate|screenshot|snapshot|shortcut|scroll|powershell|process|registry|clipboard)/.test(
      name
    )
  ) {
    return 'unknown'
  }
  return 'unknown'
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Plain words for what a held MCP call would do. */
function sayFor(server: string, tool: string, input: Record<string, unknown>): string {
  const to = text(input.to) || text(input.recipient) || text(input.channel) || text(input.email)
  if (/send_gmail_draft/.test(tool)) {
    return `Send an email${to ? ` to ${to}` : ` (draft ${text(input.draftId) || 'unnamed'})`}`
  }
  if (/post_slack|post_slack_card|post_slack_file|reply_as_bot/.test(tool)) {
    return `Post to Slack${to ? ` (${to})` : ''}`
  }
  if (/create_google_calendar_event/.test(tool)) {
    const guests = [input.attendees, input.guests].find((g) => Array.isArray(g) && g.length > 0)
    return Array.isArray(guests)
      ? `Invite ${guests.length} guest(s) to a calendar event`
      : 'Create a calendar event'
  }
  if (/share_google_drive_file/.test(tool)) {
    return `Share a Google Drive file${to ? ` with ${to}` : ''}`
  }
  if (/jira|linear/.test(tool) && /comment/.test(tool)) {
    return `Comment on a ${/jira/.test(tool) ? 'Jira' : 'Linear'} issue`
  }
  if (/artifact|publish/.test(tool)) {
    return 'Publish a page'
  }
  return `Call ${server === 'orca-control' ? '' : `${server}: `}${tool.replaceAll('_', ' ')}`
}

/** Splits `mcp__server__tool`. */
export function parseMcpName(toolName: string): { server: string; tool: string } | null {
  const match = /^mcp__(.+?)__(.+)$/.exec(toolName)
  return match ? { server: match[1]!, tool: match[2]! } : null
}

export type McpFacts = {
  /** Lower-case names of the owner's own bots, so a handoff to one is not "to another person". */
  ownBots?: readonly string[] | undefined
}

/** A held handoff: it leaves the owner's tree. */
function handoffHold(input: Record<string, unknown>, facts: McpFacts): Hold | null {
  const to = text(input.to).trim()
  if (text(input.on) || text(input.onClient)) {
    return hold(
      'person',
      `Send a handoff to another computer (${text(input.onClient) || text(input.on)})`
    )
  }
  if (/^(dispatch|run|orca_session_id):/i.test(to)) {
    return null
  }
  const bot = /^bot:(.+)$/i.exec(to)
  if (bot && facts.ownBots?.includes(bot[1]!.trim().toLowerCase())) {
    return null
  }
  return hold('person', `Send a handoff to ${to || 'someone outside your own bots'}`)
}

const ORCA_READ_COMMAND =
  /^\s*(orca\s+)?(orchestration\s+|bots?\s+|items?\s+|agents?\s+)?(list|show|read|get|check|status|inbox|whoami|help)\b/i

export function mcpHold(
  toolName: string,
  input: Record<string, unknown>,
  facts: McpFacts
): Hold | null {
  const parsed = parseMcpName(toolName)
  if (!parsed) {
    return hold('unknown', `Use the tool ${toolName}`)
  }
  if (parsed.server === 'orca-control') {
    if (parsed.tool === 'send_handoff') {
      return handoffHold(input, facts)
    }
    if (parsed.tool === 'run_orca_command') {
      const command = text(input.command) || text(input.args)
      return ORCA_READ_COMMAND.test(command)
        ? null
        : hold('unknown', `Run an Orca command: ${command.slice(0, 80)}`)
    }
    if (ASSISTANT_SAFE_MCP_TOOLS.has(toolName)) {
      return null
    }
  }
  return hold(kindOf(parsed.tool), sayFor(parsed.server, parsed.tool, input))
}
