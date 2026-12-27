import type { NativeChatStructuredViewProps } from '../native-chat-view-types'
import {
  NativeChatClaudeSubscriptionContext,
  useNativeChatClaudeSubscription
} from './native-chat-claude-subscription'

/** The chat's subscription, for the composer bar below. */
export function NativeChatClaudeSubscriptionProvider({
  pane,
  isWorking,
  children
}: {
  pane: Pick<NativeChatStructuredViewProps, 'target' | 'sessionId' | 'agent' | 'isVisible'>
  isWorking: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const subscription = useNativeChatClaudeSubscription({
    target: pane.target,
    sessionId: pane.sessionId,
    agent: pane.agent,
    isVisible: pane.isVisible,
    isWorking
  })
  return (
    <NativeChatClaudeSubscriptionContext.Provider value={subscription}>
      {children}
    </NativeChatClaudeSubscriptionContext.Provider>
  )
}
