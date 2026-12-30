import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import {
  ASSISTANT_ORCA_TOOLS,
  ASSISTANT_OWN_TOOLS,
  ASSISTANT_TOOL_SET
} from '../../../shared/bots/bot-assistant'
import { RuntimeClient } from '../../runtime/client'
import { createOrcaControlMcp } from './server'

async function names(toolSet?: typeof ASSISTANT_TOOL_SET): Promise<string[]> {
  const server = createOrcaControlMcp(new RuntimeClient('unused', 1000, null, null), 'bot', toolSet)
  const client = new Client({ name: 'assistant-catalog', version: '1.0.0' })
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair()
  await server.connect(serverSide)
  await client.connect(clientSide)
  try {
    return (await client.listTools()).tools.map((tool) => tool.name)
  } finally {
    await client.close()
    await server.close()
  }
}

describe('the Assistant MCP server', () => {
  it('registers exactly the Assistant tools and no other', async () => {
    const assistant = await names(ASSISTANT_TOOL_SET)
    const expected = [...ASSISTANT_ORCA_TOOLS, ...ASSISTANT_OWN_TOOLS]
    expect(assistant.toSorted()).toEqual(expected.toSorted())
  })

  it('names only tools that exist in Orca Control, so a typo cannot hide a missing tool', async () => {
    const control = new Set(await names())
    for (const name of ASSISTANT_ORCA_TOOLS) {
      expect(control.has(name), name).toBe(true)
    }
  })

  it('leaves out what a bot has but the Assistant must not: approvals, release, commands, files', async () => {
    const assistant = new Set(await names(ASSISTANT_TOOL_SET))
    const control = await names()
    const refused = control.filter((name) => !assistant.has(name))
    for (const name of [
      'answer_worker_approval',
      'release_worker',
      'keep_worker_open',
      'update_task_progress',
      'forget_bot_memory'
    ]) {
      expect(refused, name).toContain(name)
    }
  })
})
