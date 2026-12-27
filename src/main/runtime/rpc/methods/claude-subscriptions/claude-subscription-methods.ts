import { defineMethod, InvalidArgumentError, type RpcContext } from '../../core'
import { isAgentRpcCaller } from '../../callers/rpc-caller-identity'
import { claudeSubscriptions } from '../../../../claude-subscriptions/claude-subscriptions'
import type { ClaudeSubscriptionStatus } from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import {
  ClaudeSubscriptionPickParams,
  ClaudeSubscriptionStatusParams
} from '../../../../../shared/rpc-contract/claude-subscriptions/claude-subscription-params'

/** The choice is the person's; an agent's CLI gets none of it. */
function personOnly(context: RpcContext): void {
  if (isAgentRpcCaller(context.caller)) {
    throw new InvalidArgumentError('Team subscriptions are managed by you, not by an agent.')
  }
}

/** Team subscriptions for the owner's Claude chats, from the CRM with the sign-in Orca already holds. No method returns a token,
 *  and none signs in or out: that is Orca's own CRM sign-in. */
export const CLAUDE_SUBSCRIPTION_METHODS = [
  defineMethod({
    name: 'claudeSubscription.status',
    permission: 'workspace',
    share: 'not-shared',
    params: ClaudeSubscriptionStatusParams,
    handler: (params, context): Promise<ClaudeSubscriptionStatus> => {
      personOnly(context)
      return claudeSubscriptions.status(params.chatId)
    }
  }),
  defineMethod({
    name: 'claudeSubscription.pick',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: ClaudeSubscriptionPickParams,
    handler: (params, context): Promise<ClaudeSubscriptionStatus> => {
      personOnly(context)
      return claudeSubscriptions.pick(params.chatId, params.subscriptionId)
    }
  })
]
