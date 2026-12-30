import { assistantFixture } from '../../shared/bots/assistant-test-fixture'
import { describe, expect, it } from 'vitest'
import { ASSISTANT_CLAUDE_TOOL_NAMES } from '../../shared/bots/bot-assistant'
import { claudeReadOnlyOptions } from './claude-structured-read-only-options'

async function decide(toolName: string): Promise<string | undefined> {
  const options = claudeReadOnlyOptions('assistant')
  const hook = options.hooks?.PreToolUse?.[0]?.hooks[0]
  const out = await hook?.(
    assistantFixture({ hook_event_name: 'PreToolUse', tool_name: toolName, tool_input: {} }),
    undefined,
    { signal: new AbortController().signal }
  )
  const specific = out && 'hookSpecificOutput' in out ? out.hookSpecificOutput : undefined
  return specific && 'permissionDecision' in specific
    ? String(specific.permissionDecision)
    : undefined
}

describe('the Assistant chat as Claude is launched', () => {
  it('has no built-in tools, no settings, skills or user hooks, and only its own tool names', () => {
    const options = claudeReadOnlyOptions('assistant')
    expect(options.tools).toEqual([])
    expect(options.strictMcpConfig).toBe(true)
    expect(options.settingSources).toEqual([])
    expect(options.settings).toEqual({ disableAllHooks: true })
    expect(options.allowedTools).toEqual([...ASSISTANT_CLAUDE_TOOL_NAMES])
  })

  it('is kept as a chat: unlike a tidy-up it saves its transcript', () => {
    expect(claudeReadOnlyOptions('assistant').persistSession).not.toBe(false)
  })

  it('allows its tools and denies everything else at the hook', async () => {
    for (const name of ASSISTANT_CLAUDE_TOOL_NAMES) {
      expect(await decide(name), name).toBe('allow')
    }
    for (const name of [
      'Bash',
      'Write',
      'Skill',
      'SlashCommand',
      'Task',
      'WebFetch',
      'mcp__orca-control__run_orca_command',
      'mcp__orca-control__answer_worker_approval',
      'mcp__anything__else'
    ]) {
      expect(await decide(name), name).toBe('deny')
    }
  })
})
