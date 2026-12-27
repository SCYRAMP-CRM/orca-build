// Which team subscription each of the owner's Claude chats runs on. The subscriptions come from the CRM, asked with the
// owner's CRM sign-in that Orca already holds in memory (this class never sees a password and keeps nothing on disk).
// A chat's agent holds one login for its whole life, so moving a chat means replacing its agent: between replies, unless
// the CRM says to stop at once. The CRM is asked before each message and at least every few minutes while a reply runs.
// Every failure, and every chat with no sign-in to ask with, runs on this computer's own login.

import {
  CLAUDE_SUBSCRIPTION_SIGNED_OUT,
  type ClaudeChatOwnLoginReason,
  type ClaudeSubscriptionChatList,
  type ClaudeSubscriptionSource,
  type ClaudeSubscriptionStatus
} from '../../shared/claude-subscriptions/claude-subscription-status'
import type {
  ClaudeSubscriptionAccess,
  ClaudeSubscriptionBrokerClient,
  ClaudeSubscriptionCredential
} from './claude-subscription-broker-client'
import {
  ClaudeSubscriptionLeases,
  dropClaudeSubscription,
  freeNotAllowedClaudeChats,
  freeWaitingClaudeChat,
  inClaudeChatTurn,
  type ClaudeSubscriptionChat,
  type ClaudeSubscriptionFrame,
  type ClaudeSubscriptionHost
} from './claude-subscription-chat'
import { ClaudeSubscriptionAccessWatch } from './claude-subscription-access-watch'
import type { ClaudeSubscriptionEvent } from './claude-subscription-events'
import {
  checkClaudeSubscriptionChatOfEvent,
  checkClaudeSubscriptionBeforeMessage,
  claudeSubscriptionChatFor,
  endClaudeSubscriptionSignIn,
  observeClaudeSubscriptionFrame
} from './claude-subscription-orders'
import { startClaudeSubscriptionReplyChecks } from './claude-subscription-reply-checks'
import {
  claudeSubscriptionChatList,
  claudeSubscriptionStatus
} from './claude-subscription-chat-list'
import {
  ClaudeSubscriptionSourceChoice,
  freeChosenLocalChats,
  leaveClaudeSubscriptions
} from './claude-subscription-source'
import {
  memoryClaudeSubscriptionSourceStore,
  type ClaudeSubscriptionSourceStore
} from './claude-subscription-source-store'
import { claudeSubscriptionSignedOutText } from './claude-subscription-texts'

export type { ClaudeSubscriptionFrame, ClaudeSubscriptionHost } from './claude-subscription-chat'

const ACCESS_FRESH_MS = 60_000
/** While a reply runs the CRM is asked at least this often (the contract says every five minutes at most). */
export const CLAUDE_SUBSCRIPTION_REPLY_CHECK_MS = 4 * 60_000

/** The owner's CRM sign-in as this server holds it. `waiting`: one was kept across a restart but no browser has shown it yet. */
export type ClaudeSubscriptionOwnerState = {
  credential: ClaudeSubscriptionCredential | null
  waiting: boolean
}

export type ClaudeChatSubscriptionsDeps = {
  owner: () => ClaudeSubscriptionOwnerState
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
  /** Tests only: how often access is looked for while the connection is shut for lack of it. */
  accessProbeMs?: number
}

export class ClaudeChatSubscriptions {
  private readonly chats = new Map<string, ClaudeSubscriptionChat>()
  private readonly leases: ClaudeSubscriptionLeases
  private checks: ReturnType<typeof setInterval> | null = null
  private readonly events: ReturnType<ClaudeChatSubscriptionsDeps['events']>
  private readonly accessWatch: ClaudeSubscriptionAccessWatch
  private hadCredential = false
  private access: { value: ClaudeSubscriptionAccess; at: number } | null = null
  private problem: string | null = null
  private host: ClaudeSubscriptionHost | null = null
  private readonly choice: ClaudeSubscriptionSourceChoice

  constructor(private readonly deps: ClaudeChatSubscriptionsDeps) {
    this.choice = new ClaudeSubscriptionSourceChoice(
      deps.owner,
      deps.sources ?? memoryClaudeSubscriptionSourceStore()
    )
    this.leases = new ClaudeSubscriptionLeases({
      broker: deps.broker,
      now: deps.now,
      computer: deps.computer,
      onHeld: () => this.keepChecking()
    })
    this.accessWatch = new ClaudeSubscriptionAccessWatch({
      allowed: () => this.refreshAccess(true).then(() => this.access?.value.allowed === true),
      back: () => this.accessBack(),
      ...(deps.accessProbeMs ? { everyMs: deps.accessProbeMs } : {})
    })
    this.events = deps.events({
      onEvent: (event) => this.onServiceEvent(event),
      onNotAllowed: () => this.accessWatch.start()
    })
  }

  bindHost(host: ClaudeSubscriptionHost): void {
    this.host = host
  }

  /** Whether the owner's CRM sign-in is held here, now. A new one frees every chat that was waiting for it. */
  get signedIn(): boolean {
    const credential = this.deps.owner().credential
    const held = credential !== null && credential.serviceUrl !== null
    if (held && !this.hadCredential) {
      this.problem = null
      this.chats.forEach(freeWaitingClaudeChat)
    }
    this.hadCredential = held
    return held
  }

  /** Where this person's Claude chats get their login: `crm` (today's behaviour) until they choose `local`. */
  get source(): ClaudeSubscriptionSource {
    return this.choice.current
  }

  /**
   * The person's choice for every Claude chat on this computer, workers included, open ones and new ones. `local`: leases are
   * given back, nothing asks the service for a subscription, and each chat's next reply runs on this computer's own login.
   * `crm`: each chat takes a subscription from its next reply, where the service gives one. A reply that is running is never cut.
   * Nothing changes while no CRM sign-in is held: the choice belongs to a person.
   */
  async setSource(source: ClaudeSubscriptionSource): Promise<ClaudeSubscriptionStatus> {
    if (this.signedIn && this.choice.set(source)) {
      if (source === 'local') {
        this.events.close()
        this.accessWatch.stop()
        await leaveClaudeSubscriptions(this.chats.values(), this.leases, this.host)
      } else {
        freeChosenLocalChats(this.chats.values())
      }
    }
    return this.status()
  }

  /**
   * The owner's sign-in ended (sign-out, expiry, the CRM refusing it). While another sign-in of the owner is held the chats
   * go on with it. Otherwise their leases are given back with the credential that just ended, and each chat goes back to
   * this computer's own login from its next message (a reply that is running finishes on the subscription it began on).
   */
  async signInEnded(ended: ClaudeSubscriptionCredential): Promise<void> {
    if (this.signedIn) {
      return
    }
    this.events.close()
    this.accessWatch.stop()
    this.access = null
    this.problem = null
    await endClaudeSubscriptionSignIn([...this.chats.values()], ended, this.checkDeps())
    this.deps.forgetPass(ended.id)
  }

  /** `fresh`: the person pressed Refresh, so the service is asked again whatever the last answer was. */
  async status(sessionId?: string, fresh = false): Promise<ClaudeSubscriptionStatus> {
    if (this.signedIn) {
      // A refusal the last answer does not agree with is checked at once.
      const refused = sessionId ? this.chats.get(sessionId)?.reason === 'not-allowed' : false
      await this.refreshAccess(fresh || (refused && this.access?.value.allowed === true))
    }
    if (!this.signedIn) {
      return {
        ...CLAUDE_SUBSCRIPTION_SIGNED_OUT,
        problem: claudeSubscriptionSignedOutText(this.deps.owner())
      }
    }
    return claudeSubscriptionStatus({
      username: this.deps.owner().credential?.displayName ?? null,
      source: this.source,
      access: this.access?.value,
      chat: sessionId ? this.chats.get(sessionId) : undefined,
      withChat: sessionId !== undefined,
      problem: this.problem
    })
  }

  /** The owner's Claude chats this server has started, newest first, and where each one's next reply runs. Reads what is
   *  held; asks nobody. */
  chatList(): ClaudeSubscriptionChatList {
    return claudeSubscriptionChatList(
      this.deps.owner(),
      this.signedIn,
      this.chats.values(),
      this.host,
      this.access?.value.allowed,
      this.source
    )
  }

  /**
   * The token a chat's new agent starts with, or null to start it on the person's own login.
   * `canTake` says whether this launch is one a subscription can go into.
   */
  async tokenForLaunch(
    sessionId: string,
    canTake: () => Promise<'yes' | 'not-covered' | 'claude-too-old'>
  ): Promise<string | null> {
    const chat = this.chat(sessionId)
    return inClaudeChatTurn(chat, async () => {
      let token: string | null = null
      if (!this.signedIn) {
        chat.reason = 'not-signed-in'
      } else if (this.source === 'local') {
        // The person chose this computer's own login: nothing asks the service.
        chat.reason = this.coverage(chat) === 'covered' ? 'chose-local' : chat.reason
      } else if (this.coverage(chat) === 'covered') {
        const answer = await canTake()
        if (answer === 'yes') {
          token = (await this.leases.acquire(chat))?.token ?? null
        } else {
          this.block(chat, answer)
        }
      }
      chat.launched = { serial: chat.serial, team: token !== null, at: this.deps.now() }
      return token
    })
  }

  /** Whether a chat's running agent should be replaced before its next message. */
  async agentOutdated(sessionId: string): Promise<boolean> {
    if (!this.signedIn || this.source === 'local') {
      // No sign-in, or the person chose Local: only an agent that holds a subscription is replaced, and no one asks the service.
      return this.chats.get(sessionId)?.launched?.team === true
    }
    const chat = this.chat(sessionId)
    return inClaudeChatTurn(chat, async () => {
      if (chat.launched?.team) {
        // The check before a message: the CRM may have turned this subscription off, or filled it.
        await checkClaudeSubscriptionBeforeMessage(chat, this.checkDeps())
        return chat.launched.serial !== chat.serial
      }
      if (chat.blocked) {
        return false
      }
      if (chat.grant && chat.launched?.serial !== chat.serial) {
        return true
      }
      if (chat.retryAt !== null && this.deps.now() < chat.retryAt) {
        // Told "not allowed": ask the service again (at most once a minute) rather than wait out ten: access may be given since.
        if (chat.reason === 'not-allowed') {
          await this.refreshAccess(false)
          // Only an answer newer than the refusal says it is over (an older "allowed" is the very thing the refusal disagreed with).
          if (this.access?.value.allowed && this.access.at > chat.refusedAt) {
            freeNotAllowedClaudeChats([chat])
          }
        }
        if (chat.retryAt !== null && this.deps.now() < chat.retryAt) {
          return false
        }
      }
      // An agent on the own login is replaced only once a subscription is really in hand.
      return this.coverage(chat) === 'covered' && (await this.leases.acquire(chat)) !== null
    })
  }

  /** Whether the chat's running agent is on a subscription: its limits and usage are not the
   *  person's own account's. */
  runsOnSubscription(sessionId: string): boolean {
    return this.chats.get(sessionId)?.launched?.team === true
  }

  observe(sessionId: string, frame: ClaudeSubscriptionFrame): void {
    const chat = this.chats.get(sessionId)
    if (chat) {
      observeClaudeSubscriptionFrame(chat, frame, this.checkDeps(), this.deps.settleMs)
    }
  }

  private checkDeps() {
    return {
      broker: this.deps.broker,
      leases: this.leases,
      host: this.host,
      now: this.deps.now
    }
  }

  /** The service's open connection said a lease is wrong: ask it, and do what it answers. */
  private onServiceEvent(event: ClaudeSubscriptionEvent): void {
    checkClaudeSubscriptionChatOfEvent(this.chats.values(), event.leaseId, this.checkDeps())
  }

  private keepChecking(): void {
    // A lease was just taken: the person may use subscriptions, so the connection may be open.
    this.events.resume()
    this.accessWatch.stop()
    if (this.checks) {
      return
    }
    this.checks = startClaudeSubscriptionReplyChecks(
      () => this.chats.values(),
      () => this.host,
      this.deps.replyCheckMs ?? CLAUDE_SUBSCRIPTION_REPLY_CHECK_MS
    )
  }

  private coverage(chat: ClaudeSubscriptionChat): 'covered' | 'not-yours' | 'not-covered' {
    const coverage = this.host?.coverage(chat.sessionId) ?? 'not-covered'
    if (coverage !== 'covered') {
      this.block(chat, coverage)
    }
    return coverage
  }

  private block(chat: ClaudeSubscriptionChat, reason: ClaudeChatOwnLoginReason): void {
    dropClaudeSubscription(chat, reason)
    chat.blocked = true
  }

  /** Access is back (the service says allowed): the connection opens again, and chats that were told "not allowed" ask at once. */
  private accessBack(): void {
    this.accessWatch.stop()
    freeNotAllowedClaudeChats(this.chats.values())
    if (this.chats.size > 0 && this.signedIn && this.source === 'crm') {
      this.events.resume()
    }
  }

  private async refreshAccess(force: boolean): Promise<void> {
    const now = this.deps.now()
    if (!force && this.access && now - this.access.at < ACCESS_FRESH_MS) {
      return
    }
    const reply = await this.deps.broker.access()
    if (reply.ok) {
      const refused = this.access?.value.allowed === false
      this.access = { value: reply.value, at: this.deps.now() }
      this.problem = null
      if (refused && reply.value.allowed) {
        this.accessBack()
      }
    } else if (this.signedIn) {
      this.problem = 'The subscription service did not answer. Chats use your own Claude login.'
    }
  }

  private chat(sessionId: string): ClaudeSubscriptionChat {
    return claudeSubscriptionChatFor(this.chats, sessionId, () => this.checkDeps())
  }
}
