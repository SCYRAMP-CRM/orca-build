// The person's choice of subscription as Settings uses it: whether they may choose (the CRM's administrator only; asked of the
// CRM, kept for a few minutes per sign-in) and the save itself. A refusal is remembered, so the same request is not sent again,
// and nothing is sent for someone the CRM does not call its administrator.

import type {
  ClaudeSubscriptionPreferredResult,
  ClaudeSubscriptionStatus
} from '../../shared/claude-subscriptions/claude-subscription-status'
import type { ClaudeSubscriptionCredential } from './claude-subscription-broker-client'
import type { ClaudeSubscriptionPreferredClient } from './claude-subscription-preferred'

/** Whether the CRM calls this sign-in its administrator is asked again after this long. */
const ADMINISTRATOR_FRESH_MS = 5 * 60_000

export type ClaudeSubscriptionPreferredChoiceDeps = {
  client: ClaudeSubscriptionPreferredClient
  /** The owner's CRM sign-in, or null. */
  credential: () =>
    | ClaudeSubscriptionCredential
    | null
    | Promise<ClaudeSubscriptionCredential | null>
  /** The subscriptions' own status; `fresh` asks the service again. */
  status: (chatId: string | undefined, fresh: boolean) => Promise<ClaudeSubscriptionStatus>
  now: () => number
}

export class ClaudeSubscriptionPreferredChoice {
  private known: { signIn: string; value: boolean; at: number } | null = null

  constructor(private readonly deps: ClaudeSubscriptionPreferredChoiceDeps) {}

  /** The status, and with `choice` whether the person may choose their subscription. */
  async status(
    chatId: string | undefined,
    fresh: boolean,
    choice: boolean
  ): Promise<ClaudeSubscriptionStatus> {
    const status = await this.deps.status(chatId, fresh)
    return choice && status.signedIn
      ? { ...status, canChoose: await this.mayChoose(fresh) }
      : status
  }

  /** Whether the CRM calls this sign-in its administrator; null where it could not say. */
  async mayChoose(fresh: boolean): Promise<boolean | null> {
    const credential = await this.deps.credential()
    if (!credential) {
      return null
    }
    const { known } = this
    if (
      !fresh &&
      known?.signIn === credential.id &&
      this.deps.now() - known.at < ADMINISTRATOR_FRESH_MS
    ) {
      return known.value
    }
    const value = await this.deps.client.administrator(credential)
    this.known = value === null ? null : { signIn: credential.id, value, at: this.deps.now() }
    return value
  }

  /** Saves the person's own choice (null: Automatic); the service then moves open chats after their current reply. */
  async set(subscriptionId: string | null): Promise<ClaudeSubscriptionPreferredResult> {
    const credential = await this.deps.credential()
    let result: ClaudeSubscriptionPreferredResult['result'] = 'failed'
    if (credential) {
      result = (await this.mayChoose(false)) === false ? 'not-administrator' : 'failed'
      if (result === 'failed') {
        result = await this.deps.client.save(credential, subscriptionId)
        if (result === 'not-administrator') {
          this.known = { signIn: credential.id, value: false, at: this.deps.now() }
        }
      }
    }
    // The service is read fresh; who may choose was just settled above.
    const status = await this.deps.status(undefined, true)
    return {
      result,
      status: status.signedIn ? { ...status, canChoose: await this.mayChoose(false) } : status
    }
  }
}
