import { defineMethod, InvalidArgumentError, type RpcContext } from '../../core'
import { isAgentRpcCaller } from '../../callers/rpc-caller-identity'
import {
  claudeSubscriptionChoice,
  claudeSubscriptions
} from '../../../../claude-subscriptions/claude-subscriptions'
import type {
  ClaudeSubscriptionChatList,
  ClaudeSubscriptionPreferredResult,
  ClaudeSubscriptionStatus
} from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import {
  ClaudeSubscriptionChatsParams,
  ClaudeSubscriptionSetPreferredParams,
  ClaudeSubscriptionSetSourceParams,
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
    handler: async (params, context): Promise<ClaudeSubscriptionStatus> => {
      personOnly(context)
      return claudeSubscriptionChoice.status(
        params.chatId,
        params.fresh === true,
        params.choice === true
      )
    }
  }),
  defineMethod({
    name: 'claudeSubscription.chats',
    permission: 'workspace',
    share: 'not-shared',
    params: ClaudeSubscriptionChatsParams,
    handler: (_params, context): Promise<ClaudeSubscriptionChatList> => {
      personOnly(context)
      return claudeSubscriptions.chatList()
    }
  }),
  defineMethod({
    name: 'claudeSubscription.setSource',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: ClaudeSubscriptionSetSourceParams,
    handler: async (params, context): Promise<ClaudeSubscriptionStatus> => {
      personOnly(context)
      if (!(await claudeSubscriptions.signedIn)) {
        throw new InvalidArgumentError(
          'Sign in to the CRM first: the choice belongs to the signed-in person.'
        )
      }
      return claudeSubscriptions.setSource(params.source)
    }
  }),
  defineMethod({
    name: 'claudeSubscription.setPreferred',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: ClaudeSubscriptionSetPreferredParams,
    handler: async (params, context): Promise<ClaudeSubscriptionPreferredResult> => {
      personOnly(context)
      if (!(await claudeSubscriptions.signedIn)) {
        throw new InvalidArgumentError(
          'Sign in to the CRM first: the choice belongs to the signed-in person.'
        )
      }
      return claudeSubscriptionChoice.set(params.subscriptionId)
    }
  })
]
