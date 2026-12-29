// What a Claude chat's start says when its agent found no login and the reason is the subscription.

import { AgentSessionAcquisitionRefusal } from '../native-chat/agent-session-wire/providers/structured-agent-session-adapter-errors'
import { claudeSubscriptionCauseSentence } from './claude-subscription-cause'
import { claudeSubscriptions } from './claude-subscriptions'

export async function claudeLoginRefusal(
  sessionId: string,
  otherwise: AgentSessionAcquisitionRefusal
): Promise<AgentSessionAcquisitionRefusal> {
  const cause = await claudeSubscriptions.noLoginCause(sessionId)
  return cause
    ? new AgentSessionAcquisitionRefusal(claudeSubscriptionCauseSentence(cause), cause)
    : otherwise
}
