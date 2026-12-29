// What happens to a chat without the person asking: the service moves or stops it, or the reply it
// was writing hits its subscription's limit.

import type {
  ClaudeSubscriptionBrokerClient,
  ClaudeSubscriptionCredential,
  ClaudeSubscriptionOrder,
  ClaudeSubscriptionReply,
  ClaudeSubscriptionSwitchReason,
  ClaudeSubscriptionUsageReport
} from './claude-subscription-broker-client'
import { ClaudeSubscriptionUsageMeter } from './claude-subscription-usage-meter'
import {
  dropClaudeSubscription,
  inClaudeChatTurn,
  isClaudeNotAllowedCode,
  newClaudeSubscriptionChat,
  type ClaudeSubscriptionChat,
  type ClaudeSubscriptionFrame,
  type ClaudeSubscriptionHost,
  type ClaudeSubscriptionLeases
} from './claude-subscription-chat'

const CONTINUE_WINDOW_MS = 10 * 60_000
const MAX_CONTINUES_PER_WINDOW = 5
/** Two asks before one message (the host asks twice) are one check. */
const CHECK_DEDUPE_MS = 2_000
/** After a check got no answer, messages go on without waiting for one for this long. */
const CHECK_BACKOFF_MS = 30_000
const TAKEN_AWAY = 'The subscription this chat was using was taken away.'

/**
 * Why a switch is made, for the service's own log. Only a subscription turned off, or an order to stop at once, takes the chat off
 * the one it is on when the move fails. Every other reason, one this version does not know included, is a wish: the chat moves
 * before its next reply, a reply is never cut, and a failed move leaves the chat where it is.
 */
function switchReasonOf(order: ClaudeSubscriptionOrder): ClaudeSubscriptionSwitchReason {
  if (order.reason === 'preferred' || order.reason === 'near_full') {
    return order.reason
  }
  return order.reason === 'off' || order.stopNow || order.reason === null ? 'off' : 'near_full'
}

export async function followClaudeSubscriptionOrder(
  chat: ClaudeSubscriptionChat,
  order: ClaudeSubscriptionOrder,
  leases: ClaudeSubscriptionLeases,
  host: ClaudeSubscriptionHost | null
): Promise<void> {
  if (order.action === 'continue' || !chat.grant) {
    return
  }
  // At the limit itself the move is made as one for the limit, which also rests the old one.
  if (order.action === 'switch' && order.reason === 'near_full' && chat.limitPending) {
    return
  }
  const replying = host?.isReplying(chat.sessionId) === true
  if (order.action === 'stop') {
    leases.giveBack(chat.grant.leaseId)
    dropClaudeSubscription(
      chat,
      order.reason === 'not_allowed' ? 'not-allowed' : 'service-unavailable'
    )
  } else {
    const reason = switchReasonOf(order)
    if (!(await leases.move(chat, reason))) {
      // Still usable when the move is only a wish (nearly full, or the CRM's preferred one changed); a subscription turned off is not.
      if (reason !== 'off') {
        return
      }
      if (chat.grant) {
        leases.giveBack(chat.grant.leaseId)
      }
      dropClaudeSubscription(chat, chat.reason ?? 'none-free')
    }
  }
  if (order.stopNow) {
    await host?.stopAgent(chat.sessionId, TAKEN_AWAY)
    if (replying && chat.grant) {
      await host?.continueReply(chat.sessionId, null)
    }
  } else if (order.action === 'stop' && !replying) {
    await host?.releaseIdleAgent(chat.sessionId)
  }
}

/** A reply cut by the subscription's limit goes on under another one. */
export async function continueAfterClaudeSubscriptionLimit(
  chat: ClaudeSubscriptionChat,
  leases: ClaudeSubscriptionLeases,
  host: ClaudeSubscriptionHost | null,
  now: number
): Promise<void> {
  const cut = await host?.usageLimitCut(chat.sessionId)
  const launched = chat.launched
  if (
    !host ||
    !cut ||
    !launched?.team ||
    cut.turnItemId === chat.handledCut ||
    (cut.turnEndedAt !== undefined && cut.turnEndedAt < launched.at)
  ) {
    return
  }
  chat.handledCut = cut.turnItemId
  chat.continuedAt = chat.continuedAt.filter((at) => now - at < CONTINUE_WINDOW_MS)
  if (chat.continuedAt.length >= MAX_CONTINUES_PER_WINDOW) {
    return
  }
  const resetsAt = chat.limitResetsAt ?? cut.resetsAt
  chat.limitResetsAt = null
  // Already moved since this agent started: the cut was the old subscription's.
  if (launched.serial === chat.serial && !(await leases.move(chat, 'limit', resetsAt))) {
    return
  }
  chat.continuedAt.push(now)
  await host.releaseIdleAgent(chat.sessionId)
  await host.continueReply(chat.sessionId, cut)
}

export type ClaudeSubscriptionCheckDeps = {
  broker: ClaudeSubscriptionBrokerClient
  leases: ClaudeSubscriptionLeases
  host: ClaudeSubscriptionHost | null
  now: () => number
}

/** A reading of the chat's use goes to the service; its answer is followed unless the chat has moved on since. */
export function sendClaudeSubscriptionReport(
  chat: ClaudeSubscriptionChat,
  report: ClaudeSubscriptionUsageReport,
  deps: ClaudeSubscriptionCheckDeps
): void {
  const leaseId = chat.grant?.leaseId
  if (!leaseId) {
    return
  }
  // The answer is about the subscription held now, not one moved to while it was on its way.
  const told = chat.serial
  void deps.broker
    .report(leaseId, report)
    .then((reply) =>
      inClaudeChatTurn(chat, () => followClaudeSubscriptionReport(chat, reply, told, leaseId, deps))
    )
    .catch(() => {})
}

/** What the CRM said to a usage report: its order is followed, or a lease it no longer holds is taken anew. */
export async function followClaudeSubscriptionReport(
  chat: ClaudeSubscriptionChat,
  reply: ClaudeSubscriptionReply<ClaudeSubscriptionOrder>,
  told: number,
  leaseId: string,
  deps: ClaudeSubscriptionCheckDeps
): Promise<void> {
  // Moved since the question was asked: the answer was about an earlier subscription.
  if (chat.serial !== told || chat.grant?.leaseId !== leaseId) {
    return
  }
  if (reply.ok) {
    if (reply.value.action === 'continue') {
      chat.confirmedAt = deps.now()
    }
    await followClaudeSubscriptionOrder(chat, reply.value, deps.leases, deps.host)
  } else if (isClaudeNotAllowedCode(reply.code)) {
    // The service no longer lets this person use subscriptions (or refused the pass again): the chat goes back to the own login.
    deps.leases.giveBack(leaseId)
    dropClaudeSubscription(chat, 'not-allowed')
  } else if (reply.code === 'NOT_SIGNED_IN') {
    // Its CRM session is over: the chat goes back to the own login (the sign-in itself is ended by local-entry within a minute).
    dropClaudeSubscription(chat, 'not-signed-in')
  } else if (reply.code === 'NOT_FOUND') {
    // The CRM no longer holds this lease (its idle hour passed): take a new one, which may be another subscription.
    chat.confirmedAt = 0
    await deps.leases.acquire(chat)
  }
}

/**
 * The plain check before a message (a report with no new calls). It runs inside the chat's own turn, so the order is
 * followed here, not queued behind it. A CRM that does not answer in time holds nothing up.
 */
export async function checkClaudeSubscriptionBeforeMessage(
  chat: ClaudeSubscriptionChat,
  deps: ClaudeSubscriptionCheckDeps
): Promise<void> {
  const grant = chat.grant
  const now = deps.now()
  if (!grant || !chat.launched?.team || now < chat.checkedUntil) {
    return
  }
  chat.checkedUntil = now + CHECK_DEDUPE_MS
  const told = chat.serial
  const reply = await deps.broker.report(grant.leaseId, chat.meter.plainReport())
  if (!reply.ok) {
    chat.checkedUntil = deps.now() + CHECK_BACKOFF_MS
  }
  // No host action here: this runs inside the very send that is about to start the agent, which already replaces one whose
  // subscription changed. Stopping or releasing it from here would wait for the send's own lane, and nothing would be answered.
  await followClaudeSubscriptionReport(chat, reply, told, grant.leaseId, { ...deps, host: null })
}

/**
 * The service said, on its open connection, that this chat's lease is wrong. That is only a reason to ask: the plain check is made
 * and its answer followed (this runs between the chat's own turns, so the host may stop or release the agent).
 */
export async function checkClaudeSubscriptionAfterEvent(
  chat: ClaudeSubscriptionChat,
  deps: ClaudeSubscriptionCheckDeps
): Promise<void> {
  const grant = chat.grant
  if (!grant || !chat.launched?.team) {
    return
  }
  const told = chat.serial
  const reply = await deps.broker.report(grant.leaseId, chat.meter.plainReport())
  await followClaudeSubscriptionReport(chat, reply, told, grant.leaseId, deps)
}

/** The limit notice lands in the chat just after the reply ends. */
const LIMIT_SETTLE_MS = 250

/** One message of a subscription chat's Claude stream: counted, noted, or (a reply's end) reported and the limit looked at. */
export function observeClaudeSubscriptionFrame(
  chat: ClaudeSubscriptionChat,
  frame: ClaudeSubscriptionFrame,
  deps: ClaudeSubscriptionCheckDeps,
  settleMs = LIMIT_SETTLE_MS
): void {
  if (!chat.launched?.team || !chat.grant) {
    return
  }
  // An agent still on the earlier subscription says nothing about the one now held.
  const current = chat.launched.serial === chat.serial
  if (frame.kind === 'call' && current) {
    chat.meter.countCall()
  } else if (frame.kind === 'limits' && current) {
    if (frame.rejected) {
      chat.limitResetsAt = frame.rejected.resetsAt
      chat.limitPending = true
    }
    chat.meter.noteWindows(frame)
  } else if (frame.kind === 'reply-ended') {
    chat.meter.report()
    const timer = setTimeout(() => {
      void inClaudeChatTurn(chat, () =>
        continueAfterClaudeSubscriptionLimit(chat, deps.leases, deps.host, deps.now())
      )
        .catch(() => {})
        .finally(() => {
          chat.limitPending = false
        })
    }, settleMs)
    timer.unref?.()
  }
}

/**
 * The owner's last sign-in ended: every lease is given back with the credential that just ended, and each chat goes back to this
 * computer's own login from its next message (a reply that is running finishes on the subscription it began on).
 */
export async function endClaudeSubscriptionSignIn(
  chats: ClaudeSubscriptionChat[],
  ended: ClaudeSubscriptionCredential,
  deps: ClaudeSubscriptionCheckDeps
): Promise<void> {
  const held = chats.filter((chat) => chat.grant)
  await Promise.all(held.map((chat) => deps.broker.release(chat.grant!.leaseId, ended)))
  for (const chat of chats) {
    dropClaudeSubscription(chat, 'not-signed-in')
  }
  await Promise.all(
    held
      .filter((chat) => !deps.host?.isReplying(chat.sessionId))
      .map((chat) => deps.host?.releaseIdleAgent(chat.sessionId))
  )
}

/** The chat for a session, made on first use; its usage meter reports through the chat's lease. */
export function claudeSubscriptionChatFor(
  chats: Map<string, ClaudeSubscriptionChat>,
  sessionId: string,
  deps: () => ClaudeSubscriptionCheckDeps
): ClaudeSubscriptionChat {
  let chat = chats.get(sessionId)
  if (!chat) {
    const meter = new ClaudeSubscriptionUsageMeter((report) => {
      const held = chats.get(sessionId)
      if (held) {
        sendClaudeSubscriptionReport(held, report, deps())
      }
    }, deps().now)
    chat = newClaudeSubscriptionChat(sessionId, meter)
    chats.set(sessionId, chat)
  }
  return chat
}

/** The service's open connection said a lease is wrong: the chat on it asks the service, and does what it answers. */
export function checkClaudeSubscriptionChatOfEvent(
  chats: Iterable<ClaudeSubscriptionChat>,
  leaseId: string,
  deps: ClaudeSubscriptionCheckDeps
): void {
  const chat = [...chats].find((entry) => entry.grant?.leaseId === leaseId)
  if (chat) {
    // The service said this lease is wrong: it starts no new agent until the service says otherwise.
    chat.confirmedAt = 0
    void inClaudeChatTurn(chat, () => checkClaudeSubscriptionAfterEvent(chat, deps)).catch(() => {})
  }
}
