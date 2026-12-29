import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { RuntimeClient } from '../../runtime/client'
import { localChat, type ControlCaller } from './control-caller'
import { readOnly, toolResult, write } from './result'

const text = z.string().trim().min(1)
const nodeId = text.max(80).describe('Node ID from search_knowledge')

/** The owner's knowledge tree: look up, open, suggest. The owner accepts a suggestion in Orca. */
export function registerKnowledgeTools(
  server: McpServer,
  client: RuntimeClient,
  caller: ControlCaller
): void {
  const call = (method: string, params: Record<string, unknown>) =>
    toolResult(async () => {
      localChat(caller, client)
      return (await client.call('knowledge.call', { method, params })).result
    })

  server.registerTool(
    'search_knowledge',
    {
      description:
        'Search the owner’s knowledge tree by words and meaning. Set question to get an answer with the nodes and sources it came from, or a plain “not in the tree”. Never fill that gap with a guess.',
      inputSchema: z.strictObject({
        query: text.max(2000),
        question: z.boolean().optional().describe('Answer the query as a question'),
        limit: z.number().int().positive().max(50).optional()
      }),
      annotations: readOnly
    },
    ({ query, question, limit }) =>
      question
        ? call('ask', { structure: 'main', q: query })
        : call('search', { structure: 'main', q: query, typing: false, limit: limit ?? 10 })
  )

  server.registerTool(
    'open_knowledge',
    {
      description:
        'Open a node of the owner’s knowledge tree: its path, note, facts with sources, links and what is attached. Omit id for the top of the tree. Set children to list what is directly below.',
      inputSchema: z.strictObject({ id: nodeId.optional(), children: z.boolean().optional() }),
      annotations: readOnly
    },
    ({ id, children }) =>
      id && !children
        ? call('node.get', { structure: 'main', id })
        : call('tree.open', { structure: 'main', node: id ?? null })
  )

  server.registerTool(
    'suggest_knowledge',
    {
      description:
        'Suggest a fact for a node of the owner’s knowledge tree. Search first so you do not repeat what is there. Nothing changes until the owner accepts it. Never include passwords, tokens or keys.',
      inputSchema: z.strictObject({
        node: nodeId,
        fact: text.max(4000),
        why: text.max(1000).describe('Where this comes from'),
        sure: z.number().min(0).max(1).optional()
      }),
      annotations: write
    },
    ({ node, fact, why, sure }) =>
      call('suggest.add', {
        kind: 'fact',
        text: fact,
        why,
        sure: sure ?? 0.7,
        nodes: [node],
        payload: { node, text: fact, source: { kind: 'chat', title: why } }
      })
  )
}
