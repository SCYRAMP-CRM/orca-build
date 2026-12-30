import {
  CLAUDE_SUBSCRIPTION_SIGNED_OUT,
  type ClaudeSubscriptionChatList,
  type ClaudeSubscriptionSource,
  type ClaudeSubscriptionStatus
} from '../../shared/claude-subscriptions/claude-subscription-status'
import type { ClaudeChatSubscriptionsDeps } from './claude-chat-subscriptions-deps'
import type { ClaudeSubscriptionAccess } from './claude-subscription-broker-client'
import {
  freeWaitingClaudeChat,
  type ClaudeSubscriptionChat,
  type ClaudeSubscriptionHost
} from './claude-subscription-chat'
import {
  claudeSubscriptionChatList,
  claudeSubscriptionStatus
} from './claude-subscription-chat-list'
import {
  claudeSubscriptionCauseSentence,
  type ClaudeSubscriptionCause
} from './claude-subscription-cause'
import { claudeSubscriptionSignedOutText } from './claude-subscription-texts'

const ACCESS_FRESH_MS = 60_000

type AccessDeps = Pick<ClaudeChatSubscriptionsDeps, 'owner' | 'broker' | 'now'> & {
  chats: () => ReadonlyMap<string, ClaudeSubscriptionChat>
  host: () => ClaudeSubscriptionHost | null
  source: () => Promise<ClaudeSubscriptionSource>
  accessRestored: () => Promise<void>
}

export class ClaudeSubscriptionAccessState {
  private hadCredential = false
  access: { value: ClaudeSubscriptionAccess; at: number } | null = null
  problem: string | null = null
  problemCause: ClaudeSubscriptionCause | null = null

  constructor(private readonly deps: AccessDeps) {}

  async signedIn(): Promise<boolean> {
    const credential = (await this.deps.owner()).credential
    const held = credential !== null && credential.serviceUrl !== null
    if (held && !this.hadCredential) {
      this.problem = null
      this.deps.chats().forEach(freeWaitingClaudeChat)
    }
    this.hadCredential = held
    return held
  }

  async refresh(force: boolean): Promise<void> {
    const now = this.deps.now()
    if (!force && this.access && now - this.access.at < ACCESS_FRESH_MS) {
      return
    }
    const reply = await this.deps.broker.access()
    if (reply.ok) {
      const refused = this.access?.value.allowed === false
      this.access = { value: reply.value, at: this.deps.now() }
      this.problem = null
      this.problemCause = null
      if (refused && reply.value.allowed) {
        await this.deps.accessRestored()
      }
    } else if (await this.signedIn()) {
      this.problemCause = reply.blocked ? 'subscriptionBlocked' : 'subscriptionUnreachable'
      this.problem =
        reply.code === 'UNAVAILABLE'
          ? claudeSubscriptionCauseSentence(this.problemCause)
          : 'The subscription service did not give an answer about your access.'
    }
  }

  async status(sessionId?: string, fresh = false): Promise<ClaudeSubscriptionStatus> {
    if (await this.signedIn()) {
      const refused = sessionId ? this.deps.chats().get(sessionId)?.reason === 'not-allowed' : false
      await this.refresh(fresh || (refused && this.access?.value.allowed === true))
    }
    if (!(await this.signedIn())) {
      return {
        ...CLAUDE_SUBSCRIPTION_SIGNED_OUT,
        problem: claudeSubscriptionSignedOutText(await this.deps.owner())
      }
    }
    return claudeSubscriptionStatus({
      username: (await this.deps.owner()).credential?.displayName ?? null,
      source: await this.deps.source(),
      access: this.access?.value,
      chat: sessionId ? this.deps.chats().get(sessionId) : undefined,
      withChat: sessionId !== undefined,
      problem: this.problem
    })
  }

  async chatList(): Promise<ClaudeSubscriptionChatList> {
    return claudeSubscriptionChatList(
      await this.deps.owner(),
      await this.signedIn(),
      this.deps.chats().values(),
      this.deps.host(),
      this.access?.value.allowed,
      await this.deps.source()
    )
  }
}
