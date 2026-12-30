// The Assistant's three own tools. Each is one call to the host (`bots.assistant.tool`), which checks
// that the caller is an Assistant chat and does the work there; none runs a command or reads a file.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { readInjectedAgentSessionId } from '../../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import type { RuntimeClient } from '../../runtime/client'
import { readOnly, toolResult, write } from './result'

export function registerAssistantTools(server: McpServer, client: RuntimeClient): void {
  const call = async (
    operation: 'live' | 'answer' | 'undo' | 'decide' | 'instances' | 'new_instance' | 'give',
    input: Record<string, unknown> = {}
  ) => {
    const callerSessionId = readInjectedAgentSessionId(process.env)
    if (!callerSessionId) {
      throw new Error('Run this from the Assistant chat.')
    }
    return (await client.call('bots.assistant.tool', { callerSessionId, operation, ...input }))
      .result
  }
  server.registerTool(
    'assistant_live',
    {
      description:
        'The live list: every running, stuck, queued, ready or waiting piece of work of this bot, with who has it, its last step and how long. Read it instead of asking a worker where it is.',
      inputSchema: z.strictObject({}),
      annotations: readOnly
    },
    () => toolResult(() => call('live'))
  )
  server.registerTool(
    'assistant_answer',
    {
      description:
        "Record your owner's answer to a Needs you question. Orca takes the owner's own newest message in this chat as the answer, as they wrote it; you only name the item. Use it after the owner has answered here.",
      inputSchema: z.strictObject({
        item: z.string().trim().min(1).max(200).describe('Item number or UID that asks'),
        option: z.string().trim().min(1).max(200).optional()
      }),
      annotations: write
    },
    (input) => toolResult(() => call('answer', input))
  )
  server.registerTool(
    'assistant_decide',
    {
      description:
        'Name a hold (a number in the list) and the way your owner decided. Never claim your owner said yes: Orca reads their own message in this chat and answers only if it is a clear yes to that hold. If it is not, it tells you what to ask them.',
      inputSchema: z.strictObject({
        hold: z.number().int().min(1).max(9999),
        decision: z.enum(['yes', 'no'])
      }),
      annotations: write
    },
    (input) => toolResult(() => call('decide', input))
  )
  server.registerTool(
    'assistant_instances',
    {
      description:
        'Your instances: Home chats with one subject each (Emails, Leads, Orca itself). Shows name, subject, open jobs, and whether it is busy or free. Includes all your Lead Bot Homes.',
      inputSchema: z.strictObject({}),
      annotations: readOnly
    },
    () => toolResult(() => call('instances'))
  )
  server.registerTool(
    'assistant_new_instance',
    {
      description:
        'Make a new instance (a new Home chat) for a subject, such as Emails. If one already has that subject you get it back. At most five made by you.',
      inputSchema: z.strictObject({
        name: z.string().trim().min(1).max(60),
        subject: z.string().trim().min(1).max(200)
      }),
      annotations: write
    },
    (input) => toolResult(() => call('new_instance', input))
  )
  server.registerTool(
    'assistant_give',
    {
      description:
        'Give an open item of yours to an instance with the request. The item stays in your chat and goes to In progress; the instance plans it, starts workers and reports on the item. Use it again with the same item to pass on a change.',
      inputSchema: z.strictObject({
        instance: z.string().trim().min(1).max(200),
        item: z.string().trim().min(1).max(200),
        text: z.string().trim().min(1).max(8000)
      }),
      annotations: write
    },
    (input) => toolResult(() => call('give', input))
  )
  server.registerTool(
    'assistant_undo',
    {
      description:
        'Take back work you started: stops its worker and puts the item back to Planned. Deletes no files.',
      inputSchema: z.strictObject({
        item: z.string().trim().min(1).max(200),
        dispatchId: z.string().trim().min(1).max(200).optional()
      }),
      annotations: write
    },
    (input) => toolResult(() => call('undo', input))
  )
}
