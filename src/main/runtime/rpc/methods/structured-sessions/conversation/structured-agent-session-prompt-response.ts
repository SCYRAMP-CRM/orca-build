import { AGENT_CHAT_PERMISSION_MODE_OPTION_ID } from '../../../../../../shared/agent-launch/permissions/agent-chat-permission-mode-option-id'
import { noteAssistantPermissionPick } from '../../../../../bots/assistant/assistant-full-access'
import { noteChosenAccess } from '../../../../../bots/assistant/assistant-job-permissions'
import { SHARE_BY_ENVELOPE_SESSION } from '../../../../../../shared/bots/bot-share-rpc-methods'
import { defineMethod } from '../../../core'
import { clientReadsOptionsWithoutModel } from '../structured-agent-session-policy'
import {
  requireStructuredSessionHost as requireSessionHost,
  structuredCallerFor as callerFor
} from '../creation/structured-agent-session-gate'
import {
  RespondParams,
  SetOptionParams
} from '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-params'
import '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-continue-params'
import '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-rename-params'
import '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-queued-edit-params'
import { RespondToQuestionParams } from '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-question-params'

export const STRUCTURED_AGENT_SESSION_PROMPT_RESPONSE_METHODS = [
  defineMethod({
    name: 'agentSession.respondToApproval',
    permission: 'workspace',
    share: SHARE_BY_ENVELOPE_SESSION,
    params: RespondParams,
    handler: async (params, ctx) =>
      requireSessionHost(ctx, params.envelope.sessionId).respondToPrompt(callerFor(ctx), {
        ...params,
        kind: 'approval'
      })
  }),
  defineMethod({
    name: 'agentSession.respondToQuestion',
    permission: 'workspace',
    share: SHARE_BY_ENVELOPE_SESSION,
    params: RespondToQuestionParams,
    handler: async (params, ctx) =>
      requireSessionHost(ctx, params.envelope.sessionId).respondToPrompt(callerFor(ctx), {
        ...params,
        kind: 'question'
      })
  }),
  defineMethod({
    name: 'agentSession.setOption',
    permission: 'workspace',
    share: SHARE_BY_ENVELOPE_SESSION,
    params: SetOptionParams,
    handler: async (params, ctx) => {
      const result = await requireSessionHost(ctx, params.envelope.sessionId).setOption(
        { ...callerFor(ctx), readsOptionsWithoutModel: clientReadsOptionsWithoutModel(ctx) },
        params
      )
      // The Assistant's jobs follow its Full access only once a person has picked it.
      if (result.ok && params.key === AGENT_CHAT_PERMISSION_MODE_OPTION_ID && ctx.runtime.bots) {
        await noteAssistantPermissionPick(ctx.runtime, params.envelope.sessionId, params.value)
        await noteChosenAccess(ctx.runtime, params.envelope.sessionId, 'person')
      }
      return result
    }
  })
]
