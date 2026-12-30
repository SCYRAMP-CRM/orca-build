// Which team subscription each of the owner's Claude chats runs on. The subscriptions come from the CRM, asked with the
// owner's CRM sign-in that Orca already holds in memory (this class never sees a password and keeps nothing on disk).
// A chat's agent holds one login for its whole life, so moving a chat means replacing its agent: between replies, unless
// the CRM says to stop at once. The CRM is asked before each message and at least every few minutes while a reply runs.
// Every failure, and every chat with no sign-in to ask with, runs on this computer's own login.

import type {
  ClaudeChatOwnLoginReason,
  ClaudeSubscriptionChatList,
  ClaudeSubscriptionSource,
  ClaudeSubscriptionStatus
} from '../../shared/claude-subscriptions/claude-subscription-status'
import type { ClaudeSubscriptionCredential } from './claude-subscription-broker-client'
import {
  ClaudeSubscriptionLeases,
  dropClaudeSubscription,
  freeNotAllowedClaudeChats,
  inClaudeChatTurn,
  type ClaudeSubscriptionChat,
  type ClaudeSubscriptionFrame,
  type ClaudeSubscriptionHost
} from './claude-subscription-chat'
import { ClaudeSubscriptionAccessWatch } from './claude-subscription-access-watch'
import { ClaudeSubscriptionAccessState } from './claude-subscription-access-state'
import type { ClaudeSubscriptionEvent } from './claude-subscription-events'
import {
  checkClaudeSubscriptionChatOfEvent,
  claudeSubscriptionChatFor,
  endClaudeSubscriptionSignIn,
  observeClaudeSubscriptionFrame
} from './claude-subscription-orders'
import { startClaudeSubscriptionReplyChecks } from './claude-subscription-reply-checks'
import {
  ClaudeSubscriptionSourceChoice,
  freeChosenLocalChats,
  leaveClaudeSubscriptions
} from './claude-subscription-source'
import { memoryClaudeSubscriptionSourceStore } from './claude-subscription-source-store'
import type { ClaudeSubscriptionCause } from './claude-subscription-cause'
import type { ClaudeSubscriptionRecovery } from './claude-subscription-recovery'
import {
  claudeSubscriptionNoLoginCause,
  claudeSubscriptionRecovery,
  waitForClaudeSignIn
} from './claude-subscription-outage'
import type { ClaudeChatSubscriptionsDeps } from './claude-chat-subscriptions-deps'
import { claudeSubscriptionAgentOutdated } from './claude-subscription-agent-outdated'
import { ClaudeSubscriptionChatUse } from './claude-subscription-chat-use'

export type { ClaudeSubscriptionFrame, ClaudeSubscriptionHost } from './claude-subscription-chat'

/** While a reply runs the CRM is asked at least this often (the contract says every five minutes at most). */
export const CLAUDE_SUBSCRIPTION_REPLY_CHECK_MS = 4 * 60_000

export class ClaudeChatSubscriptions {
  private readonly chats = new Map<string, ClaudeSubscriptionChat>()
  private readonly leases: ClaudeSubscriptionLeases
  private checks: (() => void) | null = null
  private readonly events: ReturnType<ClaudeChatSubscriptionsDeps['events']>
  private readonly accessWatch: ClaudeSubscriptionAccessWatch
  private readonly accessState: ClaudeSubscriptionAccessState
  private host: ClaudeSubscriptionHost | null = null
  private readonly choice: ClaudeSubscriptionSourceChoice
  private readonly recovery: ClaudeSubscriptionRecovery
  private readonly chatUse = new ClaudeSubscriptionChatUse()

  constructor(private readonly deps: ClaudeChatSubscriptionsDeps) {
    this.choice = new ClaudeSubscriptionSourceChoice(
      deps.owner,
      deps.sources ?? memoryClaudeSubscriptionSourceStore()
    )
    this.accessState = new ClaudeSubscriptionAccessState({
      owner: deps.owner,
      broker: deps.broker,
      now: deps.now,
      chats: () => this.chats,
      host: () => this.host,
      source: () => this.source,
      accessRestored: () => this.accessBack()
    })
    this.leases = new ClaudeSubscriptionLeases({
      broker: deps.broker,
      now: deps.now,
      computer: deps.computer,
      onHeld: () => this.keepChecking(),
      person: () => this.choice.person()
    })
    this.recovery = claudeSubscriptionRecovery(deps, {
      signedIn: async () => (await this.signedIn) && (await this.source) === 'crm',
      answers: async () => {
        await this.accessState.refresh(true)
        return (
          this.accessState.problemCause === null && this.accessState.access?.value.allowed === true
        )
      },
      chats: () => this.chats.values(),
      host: () => this.host
    })
    this.accessWatch = new ClaudeSubscriptionAccessWatch({
      allowed: () =>
        this.accessState.refresh(true).then(() => this.accessState.access?.value.allowed === true),
      back: () => void this.accessBack(),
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
  get signedIn(): Promise<boolean> {
    return this.accessState.signedIn()
  }

  /** Where this person's Claude chats get their login: `crm` (today's behaviour) until they choose `local`. */
  get source(): Promise<ClaudeSubscriptionSource> {
    return this.choice.current
  }

  /**
   * The person's choice for every Claude chat on this computer, workers included, open ones and new ones. `local`: leases are
   * given back, nothing asks the service for a subscription, and each chat's next reply runs on this computer's own login.
   * `crm`: each chat takes a subscription from its next reply, where the service gives one. A reply that is running is never cut.
   * Nothing changes while no CRM sign-in is held: the choice belongs to a person.
   */
  private changes = Promise.resolve()

  setSource(source: ClaudeSubscriptionSource): Promise<ClaudeSubscriptionStatus> {
    // Keep the persisted preference, the event stream and the lease transition in the same order.
    const next = this.changes.then(() => this.changeSource(source))
    this.changes = next.then(
      () => {},
      () => {}
    )
    return next
  }

  private async changeSource(source: ClaudeSubscriptionSource): Promise<ClaudeSubscriptionStatus> {
    if ((await this.signedIn) && (await this.choice.set(source))) {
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
    if (await this.signedIn) {
      return
    }
    this.events.close()
    this.accessWatch.stop()
    this.recovery.stop()
    this.accessState.access = null
    this.accessState.problem = null
    await endClaudeSubscriptionSignIn([...this.chats.values()], ended, this.checkDeps())
    this.deps.forgetPass(ended.id)
  }

  async status(sessionId?: string, fresh = false): Promise<ClaudeSubscriptionStatus> {
    const status = await this.accessState.status(sessionId, fresh)
    if (sessionId === undefined) {
      return status
    }
    const chat = this.chats.get(sessionId)
    const now = this.deps.now()
    return {
      ...status,
      chatUse: this.chatUse.of({ chat, sessionId, status, host: this.host, now })
    }
  }

  chatList(): Promise<ClaudeSubscriptionChatList> {
    return this.accessState.chatList()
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
      chat.networkBlocked = false
      if ((await this.deps.owner()).waiting && this.host?.coverage(sessionId) === 'covered') {
        await waitForClaudeSignIn(this.deps)
      }
      if (!(await this.signedIn)) {
        chat.reason = 'not-signed-in'
      } else if ((await this.source) === 'local') {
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
      chat.launched = {
        serial: chat.serial,
        team: token !== null,
        at: this.deps.now(),
        ...(token !== null && chat.grant ? { subscriptionId: chat.grant.subscription.id } : {})
      }
      if (token !== null) {
        this.recovery.forget(sessionId)
      }
      return token
    })
  }

  /** A chat's agent found no login at all: why, where the reason is the subscription; null leaves the agent's own words. */
  async noLoginCause(sessionId: string): Promise<ClaudeSubscriptionCause | null> {
    return claudeSubscriptionNoLoginCause(sessionId, {
      owner: await this.deps.owner(),
      chat: this.chats.get(sessionId),
      host: this.host,
      recovery: this.recovery
    })
  }

  /** Whether a chat's running agent should be replaced before its next message. */
  async agentOutdated(sessionId: string): Promise<boolean> {
    if (!(await this.signedIn) || (await this.source) === 'local') {
      // No sign-in, or the person chose Local: only an agent that holds a subscription is replaced, and no one asks the service.
      return this.chats.get(sessionId)?.launched?.team === true
    }
    const chat = this.chat(sessionId)
    return claudeSubscriptionAgentOutdated(chat, {
      checkDeps: () => this.checkDeps(),
      leases: this.leases,
      now: this.deps.now,
      coverage: () => this.coverage(chat),
      access: async () => {
        await this.accessState.refresh(false)
        return this.accessState.access
      }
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
      if (frame.kind === 'limits') {
        this.chatUse.note(chat, frame)
      }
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
      this.deps.replyCheckMs ?? CLAUDE_SUBSCRIPTION_REPLY_CHECK_MS,
      () => {
        this.checks = null
      }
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
  private async accessBack(): Promise<void> {
    this.accessWatch.stop()
    freeNotAllowedClaudeChats(this.chats.values())
    if (this.chats.size > 0 && (await this.signedIn) && (await this.source) === 'crm') {
      this.events.resume()
    }
  }

  private chat(sessionId: string): ClaudeSubscriptionChat {
    return claudeSubscriptionChatFor(this.chats, sessionId, () => this.checkDeps())
  }
}
