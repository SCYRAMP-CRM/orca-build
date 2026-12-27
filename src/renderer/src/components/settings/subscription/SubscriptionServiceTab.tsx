import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { SubscriptionServiceView } from './SubscriptionServiceView'
import { useClaudeSubscriptionOverview } from './use-claude-subscription-overview'

/** The Subscription service tab: read on open, on Refresh, and at most once a minute while it is in view. */
export function SubscriptionServiceTab({
  target
}: {
  target: RuntimeClientTarget
}): React.JSX.Element {
  const { state, refresh } = useClaudeSubscriptionOverview(target)
  return <SubscriptionServiceView state={state} onRefresh={refresh} />
}
