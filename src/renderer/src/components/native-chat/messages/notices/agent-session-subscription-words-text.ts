import { translate } from '@/i18n/i18n'
import { AGENT_SESSION_FAILURE_COPY as COPY } from '../../../../../../shared/agent-session/failures/agent-session-failure-copy'

export const SUBSCRIPTION_FAILURE_PIECES = {
  subscriptionUnreachable: () =>
    translate(
      'components.native-chat.failureWords.subscriptionUnreachable',
      COPY.subscriptionUnreachable
    ),
  subscriptionBlocked: () =>
    translate('components.native-chat.failureWords.subscriptionBlocked', COPY.subscriptionBlocked),
  subscriptionSignedOut: () =>
    translate(
      'components.native-chat.failureWords.subscriptionSignedOut',
      COPY.subscriptionSignedOut
    ),
  subscriptionLimit: () =>
    translate('components.native-chat.failureWords.subscriptionLimit', COPY.subscriptionLimit)
}
