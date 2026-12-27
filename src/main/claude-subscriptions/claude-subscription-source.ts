// The person's choice of where their Claude chats get their login, and what a change of it does to the chats that are open.
// `local`: this computer's own login. `crm`: a subscription the CRM gives (today's behaviour, so the default).

import type { ClaudeSubscriptionSource } from '../../shared/claude-subscriptions/claude-subscription-status'
import {
  dropClaudeSubscription,
  freeWaitingClaudeChat,
  inClaudeChatTurn,
  type ClaudeSubscriptionChat,
  type ClaudeSubscriptionHost,
  type ClaudeSubscriptionLeases
} from './claude-subscription-chat'
import type { ClaudeSubscriptionSourceStore } from './claude-subscription-source-store'

type Owner = () => { credential: { userId?: string; displayName: string } | null }

/** The choice for the CRM person signed in here: kept per person, so another person signing in does not inherit it. */
export class ClaudeSubscriptionSourceChoice {
  constructor(
    private readonly owner: Owner,
    private readonly store: ClaudeSubscriptionSourceStore
  ) {}

  /** Whose choice this is; null while no CRM sign-in is held. */
  person(): string | null {
    const credential = this.owner().credential
    return credential ? (credential.userId ?? credential.displayName) : null
  }

  get current(): ClaudeSubscriptionSource {
    const person = this.person()
    return (person ? this.store.get(person) : null) ?? 'crm'
  }

  /** Keeps the choice; true when it differs from what it was. */
  set(source: ClaudeSubscriptionSource): boolean {
    const person = this.person()
    if (!person || source === this.current) {
      return false
    }
    this.store.set(person, source)
    return true
  }
}

/** Every chat that can take a subscription goes back to the own login from its next message: the lease is given back, and an
 *  idle agent that held a subscription is stopped so the next message starts a new one. A reply that is running is never cut. */
export async function leaveClaudeSubscriptions(
  chats: Iterable<ClaudeSubscriptionChat>,
  leases: ClaudeSubscriptionLeases,
  host: ClaudeSubscriptionHost | null
): Promise<void> {
  await Promise.all(
    [...chats].map((chat) =>
      inClaudeChatTurn(chat, async () => {
        if (chat.blocked) {
          // Started for someone else, or somewhere a subscription never reaches: its own reason stands.
          return
        }
        const held = chat.launched?.team === true
        if (chat.grant) {
          leases.giveBack(chat.grant.leaseId)
        }
        dropClaudeSubscription(chat, 'chose-local')
        if (held && host?.isReplying(chat.sessionId) === false) {
          await host.releaseIdleAgent(chat.sessionId)
        }
      })
    )
  )
}

/** Back to CRM: the chats that were on the own login by choice ask for a subscription at their next message. */
export function freeChosenLocalChats(chats: Iterable<ClaudeSubscriptionChat>): void {
  for (const chat of chats) {
    if (chat.reason === 'chose-local') {
      freeWaitingClaudeChat(chat)
    }
  }
}
