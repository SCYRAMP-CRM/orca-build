import { defineMethod, InvalidArgumentError, type RpcContext } from '../../core'
import { knowledgeClaudeDoor } from '../../../../claude-subscriptions/claude-subscriptions'
import type { KnowledgeClaudeAsked } from '../../../../claude-subscriptions/knowledge-claude-door'
import { VoiceReplyRefused } from '../../../../claude-subscriptions/voice-claude-reply'
import type {
  VoiceClaudeRead,
  VoiceClaudeStart,
  VoiceClaudeStatus
} from '../../../../claude-subscriptions/voice-claude-talks'
import {
  KnowledgeClaudeAskParams,
  KnowledgeClaudeReadParams,
  KnowledgeClaudeStartParams,
  KnowledgeClaudeTalkParams
} from '../../../../../shared/rpc-contract/claude-subscriptions/knowledge-claude-params'

/** The worker this Orca started, over the server's own socket; the door checks its ticket. A phone or another computer never. */
function onThisComputer(context: RpcContext): void {
  if (context.caller?.kind === 'paired-device') {
    throw new InvalidArgumentError('The knowledge worker runs on this computer only.')
  }
}

/** The knowledge tree's Claude replies, on the owner's lent subscription. As with the voice, no method returns a token. */
export const KNOWLEDGE_CLAUDE_METHODS = [
  defineMethod({
    name: 'knowledgeClaude.start',
    permission: 'workspace',
    share: 'not-shared',
    params: KnowledgeClaudeStartParams,
    handler: (params, context): Promise<VoiceClaudeStart> => {
      onThisComputer(context)
      return knowledgeClaudeDoor.start(params.ticket)
    }
  }),
  defineMethod({
    name: 'knowledgeClaude.status',
    permission: 'workspace',
    share: 'not-shared',
    params: KnowledgeClaudeTalkParams,
    handler: (params, context): Promise<VoiceClaudeStatus> => {
      onThisComputer(context)
      return knowledgeClaudeDoor.status(params.ticket, params.talkId)
    }
  }),
  defineMethod({
    name: 'knowledgeClaude.ask',
    permission: 'workspace',
    share: 'not-shared',
    params: KnowledgeClaudeAskParams,
    handler: async (params, context): Promise<KnowledgeClaudeAsked> => {
      onThisComputer(context)
      const { ticket, talkId, model, system, prompt } = params
      try {
        return await knowledgeClaudeDoor.ask(ticket, talkId, { model, system, prompt })
      } catch (error) {
        if (error instanceof VoiceReplyRefused) {
          return { refused: error.message, again: 0 }
        }
        throw error
      }
    }
  }),
  defineMethod({
    name: 'knowledgeClaude.read',
    permission: 'workspace',
    share: 'not-shared',
    params: KnowledgeClaudeReadParams,
    handler: (params, context): Promise<VoiceClaudeRead> => {
      onThisComputer(context)
      const { ticket, talkId, replyId, after } = params
      return knowledgeClaudeDoor.read(ticket, talkId, replyId, after)
    }
  }),
  defineMethod({
    name: 'knowledgeClaude.end',
    permission: 'workspace',
    share: 'not-shared',
    params: KnowledgeClaudeTalkParams,
    handler: async (params, context): Promise<{ ok: true }> => {
      onThisComputer(context)
      await knowledgeClaudeDoor.end(params.ticket, params.talkId)
      return { ok: true }
    }
  }),
  defineMethod({
    name: 'knowledgeClaude.today',
    permission: 'workspace',
    share: 'not-shared',
    params: KnowledgeClaudeStartParams,
    handler: (params, context): Promise<{ used: number; left: number; limit: number }> => {
      onThisComputer(context)
      return knowledgeClaudeDoor.today(params.ticket)
    }
  })
]
