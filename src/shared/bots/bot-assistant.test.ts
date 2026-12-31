import { describe, expect, it } from 'vitest'
import {
  ASSISTANT_CLAUDE_TOOL_NAMES,
  ASSISTANT_RPC_METHODS,
  ASSISTANT_TOOLS,
  assistantChatSettings,
  assistantToolDecision,
  isBotAssistantSession,
  isBotAssistantWorkspace
} from './bot-assistant'

const allowed = (name: string) => assistantToolDecision(name).decision === 'allow'

describe('the Assistant tool list', () => {
  it('allows exactly its own tools, by full name', () => {
    for (const name of ASSISTANT_TOOLS) {
      expect(allowed(`mcp__orca-control__${name}`), name).toBe(true)
    }
    expect(ASSISTANT_CLAUDE_TOOL_NAMES).toHaveLength(new Set(ASSISTANT_CLAUDE_TOOL_NAMES).size)
  })

  it('refuses every shell, editor, browser, web, skill, slash command and subagent tool', () => {
    for (const name of [
      'Bash',
      'PowerShell',
      'BashOutput',
      'KillShell',
      'Read',
      'Write',
      'Edit',
      'MultiEdit',
      'NotebookEdit',
      'Grep',
      'Glob',
      'WebFetch',
      'WebSearch',
      'Task',
      'Agent',
      'Skill',
      'SlashCommand',
      'ToolSearch',
      'TodoWrite',
      'ExitPlanMode',
      ''
    ]) {
      expect(allowed(name), name).toBe(false)
    }
  })

  it('refuses Orca Control tools outside the list, other servers, and look-alike names', () => {
    for (const name of [
      'mcp__orca-control__run_orca_command',
      'mcp__orca-control__find_orca_commands',
      'mcp__orca-control__browser_click',
      'mcp__orca-control__browser_type',
      'mcp__orca-control__desktop_click',
      'mcp__orca-control__send_message',
      'mcp__orca-control__answer_worker_approval',
      'mcp__orca-control__release_worker',
      'mcp__orca-control__get_skill_guide',
      'mcp__orca-control__open_file',
      'mcp__orca-control__forget_bot_memory',
      'mcp__orca-control__list_automations',
      'mcp__orca-control__post_slack_message',
      'mcp__orca-look-around__show_item',
      'mcp__other__start_worker',
      'mcp__orca-control__start_worker_now',
      'mcp__orca-control__START_WORKER',
      ' mcp__orca-control__start_worker',
      'mcp__orca-control__start_worker ',
      'orca-control__start_worker'
    ]) {
      expect(allowed(name), name).toBe(false)
    }
  })

  it('gives the model a reason that names the refused tool', () => {
    const decision = assistantToolDecision('Bash')
    expect(decision.decision === 'deny' && decision.reason).toContain('Bash')
  })

  it('never lists a tool that edits, runs, browses or approves', () => {
    for (const name of ASSISTANT_TOOLS) {
      expect(name).not.toMatch(
        /browser|desktop|emulator|command|file|slack|approval|skill|terminal/
      )
    }
  })

  it('may call no host method a shell, command or approval needs', () => {
    for (const method of [
      'agent.send',
      'agent.launch',
      'terminal.send',
      'orchestration.workerRelease',
      'orchestration.answerApproval',
      'bots.memory.forget',
      'bots.chat.reset',
      'bots.update',
      'bots.tools.add',
      'automation.create',
      'connector.act',
      'settings.update',
      'fs.writeFile'
    ]) {
      expect(ASSISTANT_RPC_METHODS.has(method), method).toBe(false)
    }
    expect(ASSISTANT_RPC_METHODS.has('orchestration.workerStart')).toBe(true)
  })
})

describe('the Assistant chat', () => {
  const bot = { assistantChat: { sessionId: 's1', folderWorkspaceId: 'f1' } }
  it('is told by its own session and workspace', () => {
    expect(isBotAssistantSession(bot, 's1')).toBe(true)
    expect(isBotAssistantSession(bot, 's2')).toBe(false)
    expect(isBotAssistantSession({}, 's1')).toBe(false)
    expect(isBotAssistantWorkspace(bot, 'folder:f1')).toBe(true)
    expect(isBotAssistantWorkspace(bot, 'folder:f2')).toBe(false)
  })

  it('is off until turned on, with ten workers at once', () => {
    expect(assistantChatSettings(null)).toEqual({
      enabled: false,
      maxWorkers: 10,
      livePlaces: [],
      holdTestFolders: [],
      holdJobs: false
    })
    expect(assistantChatSettings({ enabled: 'yes', maxWorkers: 0 })).toEqual({
      enabled: false,
      maxWorkers: 10,
      livePlaces: [],
      holdTestFolders: [],
      holdJobs: false
    })
    expect(assistantChatSettings({ enabled: true, maxWorkers: 14 })).toEqual({
      enabled: true,
      maxWorkers: 14,
      livePlaces: [],
      holdTestFolders: [],
      holdJobs: false
    })
    expect(assistantChatSettings({ holdJobs: true }).holdJobs).toBe(true)
    expect(assistantChatSettings({ holdJobs: 'yes' }).holdJobs).toBe(false)
    expect(
      assistantChatSettings({ livePlaces: [' C:\\live ', '', 4, 'G:\\My Drive'] }).livePlaces
    ).toEqual(['C:\\live', 'G:\\My Drive'])
  })
})
