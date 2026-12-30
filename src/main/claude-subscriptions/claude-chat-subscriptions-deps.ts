// What the chats' subscription manager is given.

import type {
  ClaudeSubscriptionBrokerClient,
  ClaudeSubscriptionCredential
} from './claude-subscription-broker-client'
import type { ClaudeSubscriptionEvent } from './claude-subscription-events'
import type { ClaudeSubscriptionSourceStore } from './claude-subscription-source-store'

/** The owner's CRM sign-in as this server holds it. `waiting`: one was kept across a restart but no browser has shown it yet. */
export type ClaudeSubscriptionOwnerState = {
  credential: ClaudeSubscriptionCredential | null
  waiting: boolean
  /** A subscription service is named in this computer's settings. */
  setUp?: boolean
}

export type ClaudeChatSubscriptionsDeps = {
  owner: () => ClaudeSubscriptionOwnerState | Promise<ClaudeSubscriptionOwnerState>
  broker: ClaudeSubscriptionBrokerClient
  /** The pass of a sign-in that has ended goes with it. */
  forgetPass: (signInId: string) => void
  /** The one open connection to the service, on which it says which chats must stop or move. */
  events: (handlers: {
    onEvent: (event: ClaudeSubscriptionEvent) => void
    onNotAllowed: () => void
  }) => {
    keepOpen: () => void
    resume: () => void
    close: () => void
  }
  now: () => number
  computer: () => string
  /** Where the person's choice between this computer's own login and the CRM's subscriptions is kept; memory only if none. */
  sources?: ClaudeSubscriptionSourceStore
  settleMs?: number
  replyCheckMs?: number
  /** Tests only: the wait for a sign-in after a restart, and the pauses of the look for the service. */
  signInWaitMs?: number
  signInLookMs?: number
  probeFirstMs?: number
  probeMaxMs?: number
  /** Forget any pause before the CRM is asked for a pass again. */
  resumePass?: (signInId: string) => void
  /** Tests only: how often access is looked for while the connection is shut for lack of it. */
  accessProbeMs?: number
}
