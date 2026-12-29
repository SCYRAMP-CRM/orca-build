import { KnowledgeCallParams } from '../../../../../shared/rpc-contract/knowledge/knowledge-params'
import { KnowledgeCallError } from '../../../../knowledge/knowledge-call-error'
import { knowledgeEngine } from '../../../../knowledge/knowledge'
import type { KnowledgeAsker } from '../../../../knowledge/knowledge-engine-host'
import { isAgentRpcCaller } from '../../callers/rpc-caller-identity'
import { defineMethod, type RpcContext } from '../../core'
import { itemsAccess } from '../bots-items-caller'

/** What a chat or bot may call: look things up and suggest. Changing the tree stays with the owner. */
const FOR_BOTS = new Set([
  'health',
  'search',
  'ask',
  'check',
  'tree.open',
  'tree.path',
  'tree.reveal',
  'node.get',
  'node.section',
  'suggest.add'
])

const refusal = (message: string): KnowledgeCallError =>
  new KnowledgeCallError('forbidden', message)

/** Who asks is decided here from the connection, never from what the call says. */
export function knowledgeAskerOf(context: RpcContext, method: string): KnowledgeAsker {
  if (!isAgentRpcCaller(context.caller)) {
    return { who: 'owner', how: 'screen' }
  }
  if (!FOR_BOTS.has(method)) {
    throw refusal('A bot can look things up here and suggest, not change them.')
  }
  // A chat that also answers other people would carry the owner's private things to them.
  if (itemsAccess(context).kind !== 'everyone') {
    throw refusal('This chat also works for other people, so it cannot read the knowledge tree.')
  }
  return { who: 'owner', how: 'bot' }
}

export const KNOWLEDGE_METHODS = [
  defineMethod({
    name: 'knowledge.call',
    permission: 'workspace',
    share: 'not-shared',
    params: KnowledgeCallParams,
    handler: ({ method, params }, context): Promise<unknown> =>
      knowledgeEngine.call(knowledgeAskerOf(context, method), method, params ?? {})
  })
]
