// What Claude's own answers have said of the limits, kept for the chat's use label. Memory only; it asks nobody.

import type {
  ClaudeChatLoginUse,
  ClaudeChatUseWindow
} from '../../shared/claude-subscriptions/claude-chat-login-use'
import type { ClaudeSubscriptionStatus } from '../../shared/claude-subscriptions/claude-subscription-status'
import type {
  ClaudeSubscriptionChat,
  ClaudeSubscriptionFrame,
  ClaudeSubscriptionHost
} from './claude-subscription-chat'

type Windows = { week: ClaudeChatUseWindow | null; fiveHour: ClaudeChatUseWindow | null }
type LimitsFrame = Extract<ClaudeSubscriptionFrame, { kind: 'limits' }>

export class ClaudeSubscriptionChatUse {
  /** One subscription's figures are the same for every chat on it. */
  private readonly subscriptions = new Map<string, Windows>()
  /** Chats on a computer's own login may be on different accounts, so each keeps its own. */
  private readonly own = new Map<string, Windows>()

  /** A limit message from the chat's running agent: it speaks of the login that agent was started with. */
  note(chat: ClaudeSubscriptionChat, frame: LimitsFrame): void {
    const launched = chat.launched
    if (!launched) {
      return
    }
    const [held, key] = launched.team
      ? [this.subscriptions, launched.subscriptionId]
      : [this.own, chat.sessionId]
    if (!key) {
      return
    }
    const before = held.get(key)
    held.set(key, {
      week: window(frame, 'week') ?? before?.week ?? null,
      fiveHour: window(frame, 'fiveHour') ?? before?.fiveHour ?? null
    })
  }

  /** The login a chat is really on, and what is known of its use. */
  of(input: {
    chat: ClaudeSubscriptionChat | undefined
    sessionId: string
    status: ClaudeSubscriptionStatus
    host: ClaudeSubscriptionHost | null
    now: number
  }): ClaudeChatLoginUse {
    const { chat, sessionId, status, host, now } = input
    const launched = chat?.launched
    let login: ClaudeChatLoginUse['login']
    let subscriptionId: string | undefined
    if (launched && (chat.serial === launched.serial || host?.isReplying(sessionId))) {
      // The agent keeps the login it started with until its reply is over, whatever the CRM has said since.
      login = launched.team ? 'crm' : 'local'
      subscriptionId = launched.subscriptionId
    } else if (launched) {
      subscriptionId = chat.grant?.subscription.id
      login = subscriptionId ? 'crm' : 'local'
    } else {
      // Not started on this server yet: the login its first reply is expected to take.
      const expected =
        status.signedIn &&
        status.source === 'crm' &&
        status.allowed !== false &&
        host?.coverage(sessionId) === 'covered'
      login = expected ? 'crm' : 'local'
    }
    const heard =
      login === 'local'
        ? this.own.get(sessionId)
        : subscriptionId
          ? this.subscriptions.get(subscriptionId)
          : undefined
    // The service's list already carries each subscription's last figures, so a chat that has heard none shows those.
    const listed = status.subscriptions.find((choice) => choice.id === subscriptionId)
    return {
      login,
      week: current(heard?.week ?? fromList(listed?.weekPercent), now),
      fiveHour: current(heard?.fiveHour ?? fromList(listed?.fiveHourPercent), now)
    }
  }
}

function window(frame: LimitsFrame, name: 'week' | 'fiveHour'): ClaudeChatUseWindow | null {
  const seen = frame[name]
  if (seen) {
    return seen
  }
  // "Limit reached" may come with no percentage; it says the window it names is full.
  return frame.rejected?.window === name
    ? { percent: 100, resetsAt: frame.rejected.resetsAt }
    : null
}

const fromList = (percent: number | null | undefined): ClaudeChatUseWindow | null =>
  typeof percent === 'number' ? { percent, resetsAt: null } : null

const current = (seen: ClaudeChatUseWindow | null, now: number): ClaudeChatUseWindow | null =>
  seen && (seen.resetsAt === null || seen.resetsAt > now) ? seen : null
