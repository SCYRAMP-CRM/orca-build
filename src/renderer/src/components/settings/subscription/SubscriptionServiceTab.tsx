import { SubscriptionServiceView } from './SubscriptionServiceView'
import type { ClaudeSubscriptionOverviewState } from './use-claude-subscription-overview'

/** The CRM tab: what the host says about the CRM's subscriptions, read by the page (on open, on Refresh, once a minute in view). */
export function SubscriptionServiceTab({
  state,
  onRefresh
}: {
  state: ClaudeSubscriptionOverviewState
  onRefresh: () => void
}): React.JSX.Element {
  return <SubscriptionServiceView state={state} onRefresh={onRefresh} />
}
