import { defineMethod, InvalidArgumentError, type RpcContext } from '../../core'
import { voiceClaudeTalks } from '../../../../claude-subscriptions/claude-subscriptions'
import { VoiceReplyRefused } from '../../../../claude-subscriptions/voice-claude-reply'
import { isOwnVoiceService } from '../../../../claude-subscriptions/voice-service-key'
import type {
  VoiceClaudeRead,
  VoiceClaudeStart,
  VoiceClaudeStatus
} from '../../../../claude-subscriptions/voice-claude-talks'
import {
  VoiceClaudeAskParams,
  VoiceClaudeCancelParams,
  VoiceClaudeModelParams,
  VoiceClaudeOpenParams,
  VoiceClaudeReadParams,
  VoiceClaudeSayParams,
  VoiceClaudeStartParams,
  VoiceClaudeTalkParams
} from '../../../../../shared/rpc-contract/claude-subscriptions/voice-claude-params'

/** The voice service on this computer (over the server's own socket) and Orca's own windows. A phone or another computer never. */
function onThisComputer(context: RpcContext): void {
  if (context.caller?.kind === 'paired-device') {
    throw new InvalidArgumentError('The voice talk runs on this computer only.')
  }
}

/** A reason meant to be heard comes back as words, not as an error. */
async function orRefused<T>(run: () => Promise<T>): Promise<T | { refused: string }> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof VoiceReplyRefused) {
      return { refused: error.message }
    }
    throw error
  }
}

/**
 * The voice's Claude replies, on the subscription the CRM lends to the signed-in owner. No method here returns a token: the Claude
 * process is started by Orca, and the caller reads words. Every call names its talk, and a talk is the owner's.
 */
export const VOICE_CLAUDE_METHODS = [
  defineMethod({
    name: 'voiceClaude.start',
    permission: 'workspace',
    share: 'not-shared',
    params: VoiceClaudeStartParams,
    handler: (params, context): Promise<VoiceClaudeStart> => {
      onThisComputer(context)
      return voiceClaudeTalks.start({
        ...(params.service !== undefined ? { service: params.service } : {}),
        ownCall: isOwnVoiceService(params.serviceKey)
      })
    }
  }),
  defineMethod({
    name: 'voiceClaude.status',
    permission: 'workspace',
    share: 'not-shared',
    params: VoiceClaudeTalkParams,
    handler: (params, context): Promise<VoiceClaudeStatus> => {
      onThisComputer(context)
      return voiceClaudeTalks.status(params.talkId)
    }
  }),
  defineMethod({
    name: 'voiceClaude.ask',
    permission: 'workspace',
    share: 'not-shared',
    params: VoiceClaudeAskParams,
    handler: (params, context): Promise<{ replyId: string } | { refused: string }> => {
      onThisComputer(context)
      return orRefused(() =>
        voiceClaudeTalks.ask(params.talkId, {
          ...(params.system !== undefined ? { system: params.system } : {}),
          ...(params.prompt !== undefined ? { prompt: params.prompt } : {}),
          ...(params.replyId !== undefined ? { replyId: params.replyId } : {}),
          ...(params.effort !== undefined ? { effort: params.effort } : {})
        })
      )
    }
  }),
  defineMethod({
    name: 'voiceClaude.open',
    permission: 'workspace',
    share: 'not-shared',
    params: VoiceClaudeOpenParams,
    handler: (params, context): Promise<{ ok: true } | { refused: string }> => {
      onThisComputer(context)
      return orRefused(async () => {
        await voiceClaudeTalks.open(params.talkId, {
          system: params.system,
          first: params.first,
          ...(params.effort !== undefined ? { effort: params.effort } : {}),
          ...(params.model !== undefined ? { model: params.model } : {})
        })
        return { ok: true as const }
      })
    }
  }),
  defineMethod({
    name: 'voiceClaude.model',
    permission: 'workspace',
    share: 'not-shared',
    params: VoiceClaudeModelParams,
    handler: (
      params,
      context
    ): Promise<{ model: string; changed: boolean } | { refused: string }> => {
      onThisComputer(context)
      return orRefused(() => voiceClaudeTalks.setModel(params.talkId, params.model))
    }
  }),
  defineMethod({
    name: 'voiceClaude.say',
    permission: 'workspace',
    share: 'not-shared',
    params: VoiceClaudeSayParams,
    handler: (params, context): Promise<{ replyId: string } | { refused: string }> => {
      onThisComputer(context)
      return orRefused(() => voiceClaudeTalks.say(params.talkId, params.text))
    }
  }),
  defineMethod({
    name: 'voiceClaude.note',
    permission: 'workspace',
    share: 'not-shared',
    params: VoiceClaudeSayParams,
    handler: (params, context): { ok: true } => {
      onThisComputer(context)
      voiceClaudeTalks.note(params.talkId, params.text)
      return { ok: true }
    }
  }),
  defineMethod({
    name: 'voiceClaude.read',
    permission: 'workspace',
    share: 'not-shared',
    params: VoiceClaudeReadParams,
    handler: (params, context): Promise<VoiceClaudeRead> => {
      onThisComputer(context)
      return voiceClaudeTalks.read(params.talkId, params.replyId, params.after)
    }
  }),
  defineMethod({
    name: 'voiceClaude.cancel',
    permission: 'workspace',
    share: 'not-shared',
    params: VoiceClaudeCancelParams,
    handler: async (params, context): Promise<{ ok: true }> => {
      onThisComputer(context)
      await voiceClaudeTalks.cancel(params.talkId, params.replyId)
      return { ok: true }
    }
  }),
  defineMethod({
    name: 'voiceClaude.end',
    permission: 'workspace',
    share: 'not-shared',
    params: VoiceClaudeTalkParams,
    handler: async (params, context): Promise<{ ok: true }> => {
      onThisComputer(context)
      await voiceClaudeTalks.end(params.talkId)
      return { ok: true }
    }
  })
]
