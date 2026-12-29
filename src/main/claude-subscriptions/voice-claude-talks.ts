// The voice's Claude, inside Orca. A talk borrows a subscription for the signed-in owner with the same lease code the Claude chats use
// (voice-claude-lease.ts), and every reply of the talk runs as a Claude process Orca starts itself with the lent token in its
// environment. The token never leaves this module: the voice service gets words only, so no method, log, file or message holds it.
//
// What ends a talk's lease (the talk belongs to the voice service on this computer, not to any page or phone):
//  - the voice service says the talk is over (`end`), or starts its talk again;
//  - the owner starts a call through this server's own voice service while another one holds a talk (one talk at a time). No other
//    program can take a talk that is in use: it is told that a call is open;
//  - the voice service stops asking: no call of any kind for `ttlMs` (a crashed service, a connection that was lost and not noticed);
//  - the CRM's service says stop, the person is no longer allowed, or nothing else is free when the subscription must go;
//  - the owner's CRM sign-in ends (sign-out, password change, expiry): at once, with the credential that ended;
//  - Orca stops.
// A page that is hidden or closed, or a phone that sleeps, changes nothing while the voice service holds the talk and keeps asking.

import { randomBytes } from 'node:crypto'
import type { ClaudeSubscriptionSource } from '../../shared/claude-subscriptions/claude-subscription-status'
import type { ClaudeSubscriptionCredential } from './claude-subscription-broker-client'
import type { ClaudeSubscriptionCause } from './claude-subscription-cause'
import type { ClaudeSubscriptionPasses } from './claude-subscription-pass'
import {
  VoiceClaudeLease,
  voiceClaudeMessage,
  type VoiceClaudeLeaseStart
} from './voice-claude-lease'
import { VoiceClaudeLive, type VoiceClaudeLiveRequest } from './voice-claude-live'
import {
  probeVoiceClaudeIsolation,
  runVoiceClaudeReply,
  VoiceReplyRefused,
  type VoiceClaudeEffort,
  type VoiceClaudeReplyDeps,
  type VoiceClaudeUse
} from './voice-claude-reply'

/** What a program that may not take the open call's talk is told. */
export const VOICE_CLAUDE_CALL_OPEN =
  'A call is open on this computer, so the voice cannot be used for anything else until it ends.'
/** What the older call is told when the owner's own call takes over. */
export const VOICE_CLAUDE_CALL_MOVED = 'You started a call on another device, so I carry on there.'
const TALK_ENDED = 'The talk has ended.'
/** An older talk's running answer is given this long to finish after the owner's call took over. */
const VOICE_CLAUDE_HANDOVER_MS = 30_000

/** Who asks for a talk. `service` is the asking voice service's own name for itself; `ownCall` is set by the server alone. */
export type VoiceClaudeCaller = { service?: string; ownCall?: boolean }

/** The voice service asks for its talk at least this often (a status check every few seconds); silence for this long ends the talk. */
export const VOICE_CLAUDE_TTL_MS = 60_000
/** A read of a reply waits at most this long for new words (long poll). */
export const VOICE_CLAUDE_READ_WAIT_MS = 15_000
/** A prepared reply whose words do not come is dropped (and its Claude process ended) after this long. */
export const VOICE_CLAUDE_HOLD_MS = 20_000
/** The same person signing in again: the talk waits this long for the new sign-in (a login to the CRM takes a few seconds). */
export const VOICE_CLAUDE_SIGN_IN_AGAIN_MS = 30_000

export type VoiceClaudeOwner = { credential: ClaudeSubscriptionCredential | null; waiting: boolean }

export type VoiceClaudeTalksDeps = {
  owner: () => VoiceClaudeOwner
  /** Where the person's Claude chats get their login; the voice is only on the CRM's subscription. */
  source: () => ClaudeSubscriptionSource
  passes: ClaudeSubscriptionPasses
  fetch?: typeof fetch
  computer: () => string
  reply: VoiceClaudeReplyDeps
  now?: () => number
  ttlMs?: number
  sweepMs?: number
  renewMs?: number
  readWaitMs?: number
  /** Models a caller may name besides the voice's own (the knowledge worker's talk); none for the voice. */
  mayUse?: (model: string) => boolean
  /** Whose lease this is at the service (`voice` unless said). */
  leaseName?: string
  /** A reply is over: what it took where Claude said so, and whether the subscription had no more to give. */
  onReplyEnd?: (use: VoiceClaudeUse | undefined, full: boolean) => void
  /** How long one reply may take. */
  replyTimeoutMs?: number
  /** How long a prepared reply waits for its words (tests make it short). */
  holdMs?: number
  /** How long a talk waits for the same person's new sign-in (tests make it short). */
  signInAgainMs?: number
  /** A takeover or a refusal, by kind only: never words, names or ids. */
  log?: (kind: string) => void
  /** Tests only: stand-ins for the version check and the Claude process. */
  isolated?: () => Promise<boolean>
  runReply?: typeof runVoiceClaudeReply
  openLive?: ConstructorParameters<typeof VoiceClaudeLive>[1]['open']
}

export type VoiceClaudeStart =
  | { ok: true; talkId: string; subscription: string }
  | { ok: false; code: string; message: string; cause?: ClaudeSubscriptionCause }

export type VoiceClaudeStatus =
  /** `refused`: how often another program was turned away because this talk was in use (absent: never). */
  | { state: 'active'; refused?: number }
  | { state: 'stopped'; message: string }
  | { state: 'unknown'; message: string }

export type VoiceClaudeRead = {
  /** Words that came after `after`. */
  text: string
  /** Pass this as `after` next time. */
  next: number
  done: boolean
  /** Set when the reply failed; `plain` words are meant to be said as they are. */
  error?: { message: string; plain: boolean }
  /** With the last words of a finished reply: what it took. */
  use?: VoiceClaudeUse
}

type Reply = {
  use?: VoiceClaudeUse
  id: string
  /** An answer of the open conversation: stopping it must leave the conversation usable. */
  live: boolean
  /** Set while the Claude process is started and waiting for the words (`ask` with a system only). */
  hold?: {
    resolve: (prompt: string) => void
    reject: (error: Error) => void
    timer: ReturnType<typeof setTimeout>
  }
  text: string
  done: boolean
  error?: { message: string; plain: boolean }
  abort: AbortController
  wake: Array<() => void>
}

type Talk = {
  id: string
  /** The voice service that holds it, by its own name (absent: it did not say). */
  service: string | undefined
  refused: number
  /** Set once the owner's call took over: the running answer finishes, then the conversation is closed. */
  handover: ReturnType<typeof setTimeout> | null
  credentialId: string
  /** The CRM person the talk is for: a new sign-in of the same person (same id, valid) is followed; anyone else's ends the talk. */
  userId: string | undefined
  /** Set while the person's sign-in has ended because they are signing in again: until then no new reply is asked. */
  waitingForSignInUntil: number | null
  /** The sign-in the talk began on, kept in memory only to hand its lease back if that sign-in goes away. */
  signedInAs: ClaudeSubscriptionCredential
  lease: VoiceClaudeLease
  /** The lent token: memory only, read by nothing but this module's own Claude process start. */
  token: string | null
  stopped: string | null
  lastSeen: number
  replies: Map<string, Reply>
  /** A move to another subscription that a full one asked for; the next reply waits for it. */
  moving: Promise<void> | null
  /** The one conversation kept open for the whole call, once the voice service has opened it. */
  live: VoiceClaudeLive | null
  /** The newest question asked in it. A cancel of an older reply must not stop the conversation's newer question that waits. */
  lastLive: string | null
}

const NOT_SIGNED_IN = 'Sign in to the CRM in Orca first, then start the talk again.'
const CHOSE_LOCAL =
  "Claude chats are set to this computer's own login (Settings, Subscription). The voice runs only on the shared subscription, so switch that to the CRM first."
const NO_PREPARED_REPLY = 'That reply was not prepared, or its time ran out.'
const SIGNING_IN_AGAIN = 'The CRM sign-in is being renewed. Ask again in a moment.'
const NO_TALK = 'There is no talk to answer for. Start the talk again.'
/** The voice service's connector tells this one apart (it opens the conversation again), so its first words must stay as they are. */
export const CONVERSATION_NOT_OPEN = 'The conversation is not open. Open it again.'

export class VoiceClaudeTalks {
  private readonly talks = new Map<string, Talk>()
  private sweeper: ReturnType<typeof setInterval> | null = null
  private isolation: Promise<boolean> | null = null

  constructor(private readonly deps: VoiceClaudeTalksDeps) {}

  private now(): number {
    return (this.deps.now ?? Date.now)()
  }

  /** Whether a talk is on right now (a kept-open conversation lives inside its talk). */
  get isOn(): boolean {
    return [...this.talks.values()].some((talk) => talk.stopped === null)
  }

  /**
   * A new talk for the signed-in owner. One talk at a time: the same voice service starting again replaces its own, the owner's own
   * call takes over, and anyone else is refused while a talk is in use. (The knowledge worker's door has its own lease and one
   * caller, so its newest talk simply replaces the one before.)
   */
  async start(caller: VoiceClaudeCaller = {}): Promise<VoiceClaudeStart> {
    const owner = this.deps.owner()
    const credential = owner.credential
    if (!credential?.serviceUrl) {
      return {
        ok: false,
        code: 'not-signed-in',
        ...(credential ? {} : { cause: 'subscriptionSignedOut' as const }),
        message: credential
          ? 'The subscription service is not set up on this computer.'
          : owner.waiting
            ? 'Open Orca in the browser once so the CRM sign-in is shown, then start the talk again.'
            : NOT_SIGNED_IN
      }
    }
    if (this.deps.source() === 'local') {
      return { ok: false, code: 'chose-local', message: CHOSE_LOCAL }
    }
    const theirs = this.deps.leaseName
      ? []
      : [...this.talks.values()].filter(
          (talk) => this.inUse(talk) && (!caller.service || talk.service !== caller.service)
        )
    if (theirs.length > 0 && !caller.ownCall) {
      for (const talk of theirs) {
        talk.refused += 1
      }
      this.log('refused, a call is open')
      return { ok: false, code: 'call-open', message: VOICE_CLAUDE_CALL_OPEN }
    }
    for (const older of [...this.talks.values()]) {
      if (theirs.includes(older)) {
        this.log('taken over by the owner’s own call')
        this.handOver(older)
      } else {
        this.stop(older, TALK_ENDED)
      }
      void older.lease.end().catch(() => {})
    }
    const id = randomBytes(9).toString('base64url')
    const credentialId = credential.id
    const talk: Talk = {
      id,
      service: caller.service,
      refused: 0,
      handover: null,
      credentialId,
      userId: credential.userId,
      waitingForSignInUntil: null,
      signedInAs: credential,
      token: null,
      stopped: null,
      lastSeen: this.now(),
      replies: new Map(),
      moving: null,
      live: null,
      lastLive: null,
      lease: new VoiceClaudeLease({
        // The sign-in that began the talk, read again for every call: once it is gone (or another person signed in) nothing is asked.
        credential: () => {
          const now = this.deps.owner().credential
          return now?.id === talk.credentialId ? now : null
        },
        ...(this.deps.fetch ? { fetch: this.deps.fetch } : {}),
        passes: this.deps.passes,
        talkId: id,
        ...(this.deps.leaseName ? { name: this.deps.leaseName } : {}),
        computer: this.deps.computer,
        onToken: (token) => {
          talk.token = token
          // A new subscription lifts a refusal that belonged to the old one.
          talk.live?.tokenChanged()
        },
        onStop: (message) => this.stop(talk, message),
        ...(this.deps.now ? { now: this.deps.now } : {}),
        ...(this.deps.renewMs ? { renewMs: this.deps.renewMs } : {})
      })
    }
    this.talks.set(id, talk)
    const started: VoiceClaudeLeaseStart = await talk.lease.start()
    if (!started.ok) {
      this.talks.delete(id)
      return {
        ok: false,
        code: started.reason ?? 'service-unavailable',
        message: started.message,
        ...(started.cause ? { cause: started.cause } : {})
      }
    }
    this.keepSweeping()
    return { ok: true, talkId: id, subscription: started.subscription }
  }

  /** Whether the talk is still on. Asking counts as the voice service being alive. */
  status(talkId: string): VoiceClaudeStatus {
    const talk = this.talks.get(talkId)
    if (!talk) {
      return { state: 'unknown', message: NO_TALK }
    }
    talk.lastSeen = this.now()
    this.checkSignIn(talk)
    if (talk.stopped !== null) {
      return { state: 'stopped', message: talk.stopped }
    }
    return { state: 'active', ...(talk.refused ? { refused: talk.refused } : {}) }
  }

  /** Not stopped, and its voice service still asking: a silent one is about to be swept and holds nobody up. */
  private inUse(talk: Talk): boolean {
    return (
      talk.stopped === null && this.now() - talk.lastSeen < (this.deps.ttlMs ?? VOICE_CLAUDE_TTL_MS)
    )
  }

  private log(kind: string): void {
    ;(this.deps.log ?? ((words: string) => console.warn(`[voice] talk: ${words}`)))(kind)
  }

  /** The owner's call took over: no new question is taken, and the answer being written is let finish. */
  private handOver(talk: Talk): void {
    if (talk.stopped !== null) {
      return
    }
    talk.stopped = VOICE_CLAUDE_CALL_MOVED
    const running = [...talk.replies.values()].filter((reply) => !reply.done && !reply.hold)
    if (running.length === 0) {
      this.stop(talk, VOICE_CLAUDE_CALL_MOVED)
      return
    }
    talk.handover = setTimeout(
      () => this.stop(talk, VOICE_CLAUDE_CALL_MOVED),
      VOICE_CLAUDE_HANDOVER_MS
    )
    talk.handover.unref?.()
  }

  /** Closes a handed-over talk once its last running answer is over. */
  private handedOver(talk: Talk): void {
    if (talk.handover && [...talk.replies.values()].every((reply) => reply.done || reply.hold)) {
      this.stop(talk, VOICE_CLAUDE_CALL_MOVED)
    }
  }

  /** The talk, when a Claude process may be started or asked for it now; refuses with a plain message otherwise. */
  private async mayAsk(talkId: string): Promise<Talk & { token: string }> {
    const talk = this.talks.get(talkId)
    if (!talk) {
      throw new VoiceReplyRefused(NO_TALK)
    }
    talk.lastSeen = this.now()
    this.checkSignIn(talk)
    await talk.moving
    if (!(await this.checkIsolation())) {
      throw new VoiceReplyRefused(
        "This computer's Claude is too old to be given a subscription safely."
      )
    }
    if (talk.stopped === null && talk.waitingForSignInUntil !== null) {
      throw new VoiceReplyRefused(SIGNING_IN_AGAIN)
    }
    if (talk.stopped !== null || !talk.token) {
      throw new VoiceReplyRefused(talk.stopped ?? 'No Claude subscription is held for this talk.')
    }
    return talk as Talk & { token: string }
  }

  private limitReached(talk: Talk, resetsAt: number | undefined): void {
    talk.moving = talk.lease
      .limitReached(resetsAt)
      .catch(() => {})
      .finally(() => {
        talk.moving = null
      })
  }

  /** Opens the call's one conversation: the instructions, and the chat as it is now. A second one replaces the first. */
  async open(talkId: string, request: VoiceClaudeLiveRequest): Promise<void> {
    if (this.deps.leaseName) {
      // The knowledge worker's door (its own lease name) answers single replies only; a conversation kept open is the voice's.
      throw new VoiceReplyRefused('Only the voice keeps a conversation open.')
    }
    const talk = await this.mayAsk(talkId)
    talk.live?.close()
    talk.live = new VoiceClaudeLive(request, {
      token: () => talk.token,
      moving: () => talk.moving,
      onLimit: (resetsAt) => this.limitReached(talk, resetsAt),
      reply: this.deps.reply,
      ...(this.deps.openLive ? { open: this.deps.openLive } : {})
    })
  }

  /**
   * The model the open conversation answers with from its next answer on. The conversation, the effort and the cache of what was
   * said stay; the first answer after a switch may be a little slower. A switch that fails keeps the old model, which is said back.
   */
  async setModel(talkId: string, model: string): Promise<{ model: string; changed: boolean }> {
    const talk = this.talks.get(talkId)
    if (!talk) {
      throw new VoiceReplyRefused(NO_TALK)
    }
    talk.lastSeen = this.now()
    this.checkSignIn(talk)
    if (!talk.live || talk.stopped !== null) {
      throw new VoiceReplyRefused(talk.stopped ?? CONVERSATION_NOT_OPEN)
    }
    return talk.live.setModel(model)
  }

  /** Something the conversation should know; it is not answered. */
  note(talkId: string, text: string): void {
    const talk = this.talks.get(talkId)
    if (talk?.live) {
      talk.lastSeen = this.now()
      talk.live.note(text)
    }
  }

  /** The owner's words in the open conversation; the answer is read with `read`. */
  async say(talkId: string, text: string): Promise<{ replyId: string }> {
    const talk = await this.mayAsk(talkId)
    const live = talk.live
    if (!live) {
      throw new VoiceReplyRefused(CONVERSATION_NOT_OPEN)
    }
    const { reply, wake } = this.newReply(talk, true)
    talk.lastLive = reply.id
    this.follow(
      talk,
      reply,
      wake,
      live.say(text, (piece) => {
        if (!reply.abort.signal.aborted) {
          reply.text += piece
          wake()
        }
      })
    )
    return { replyId: reply.id }
  }

  /** Starts one reply; its words are read with `read`. Refuses with a plain message when the talk is over. */
  async ask(
    talkId: string,
    request: {
      system?: string
      prompt?: string
      replyId?: string
      effort?: VoiceClaudeEffort
      model?: string
    }
  ): Promise<{ replyId: string }> {
    const talk = await this.mayAsk(talkId)
    if (request.replyId !== undefined) {
      // The words for a reply that was prepared while the person was still speaking.
      const held = talk.replies.get(request.replyId)
      const hold = held?.hold
      if (!held || !hold || request.prompt === undefined) {
        throw new VoiceReplyRefused(NO_PREPARED_REPLY)
      }
      clearTimeout(hold.timer)
      held.hold = undefined
      hold.resolve(request.prompt)
      return { replyId: held.id }
    }
    if (request.model !== undefined && !this.deps.mayUse?.(request.model)) {
      throw new VoiceReplyRefused('That model is not offered here.')
    }
    if (request.system === undefined) {
      throw new VoiceReplyRefused(NO_PREPARED_REPLY)
    }
    const system = request.system
    // Only one reply is held at a time: a newer one replaces it.
    for (const old of talk.replies.values()) {
      if (old.hold) {
        clearTimeout(old.hold.timer)
        old.hold = undefined
        old.abort.abort()
      }
    }
    const holder: { current?: NonNullable<Reply['hold']> } = {}
    const prompt: string | Promise<string> =
      request.prompt ??
      new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          reply.hold = undefined
          reply.abort.abort()
          reject(new Error('No words came for the prepared reply'))
        }, this.deps.holdMs ?? VOICE_CLAUDE_HOLD_MS)
        timer.unref?.()
        holder.current = { resolve, reject, timer }
      })
    const { reply, wake } = this.newReply(talk, false)
    if (holder.current) {
      reply.hold = holder.current
    }
    const run = this.deps.runReply ?? runVoiceClaudeReply
    let full = false
    const answer = run(
      {
        token: talk.token,
        system,
        prompt,
        ...(request.effort ? { effort: request.effort } : {}),
        ...(request.model !== undefined ? { model: request.model } : {}),
        ...(this.deps.replyTimeoutMs ? { timeoutMs: this.deps.replyTimeoutMs } : {}),
        signal: reply.abort.signal,
        onUse: (use) => {
          reply.use = use
        },
        onText: (text) => {
          reply.text += text
          wake()
        },
        onLimit: (resetsAt) => {
          full = true
          this.limitReached(talk, resetsAt)
        }
      },
      this.deps.reply
    )
    this.follow(talk, reply, wake, answer, () => full)
    return { replyId: reply.id }
  }

  private newReply(talk: Talk, live: boolean): { reply: Reply; wake: () => void } {
    const reply: Reply = {
      id: randomBytes(9).toString('base64url'),
      live,
      text: '',
      done: false,
      abort: new AbortController(),
      wake: []
    }
    talk.replies.set(reply.id, reply)
    // The oldest finished replies are forgotten: a talk keeps a handful.
    for (const [key, old] of talk.replies) {
      if (old.done && talk.replies.size > 8) {
        talk.replies.delete(key)
      }
    }
    const wake = (): void => {
      for (const resume of reply.wake.splice(0)) {
        resume()
      }
    }
    return { reply, wake }
  }

  /** Marks the reply done when its answer is, with the reason when it failed. */
  private follow(
    talk: Talk,
    reply: Reply,
    wake: () => void,
    answer: Promise<unknown>,
    full?: () => boolean
  ): void {
    void answer.then(
      () => {
        reply.done = true
        if (full) {
          this.deps.onReplyEnd?.(reply.use, full())
        }
        wake()
        this.handedOver(talk)
      },
      (error: unknown) => {
        if (!reply.abort.signal.aborted && !reply.done) {
          reply.error =
            error instanceof VoiceReplyRefused
              ? { message: talk.stopped ?? error.message, plain: true }
              : { message: 'Claude did not answer', plain: false }
        }
        reply.done = true
        if (full) {
          this.deps.onReplyEnd?.(reply.use, full())
        }
        wake()
        this.handedOver(talk)
      }
    )
  }

  /** Long poll: returns as soon as there are words after `after`, or the reply is over, or the wait runs out. */
  async read(talkId: string, replyId: string, after: number): Promise<VoiceClaudeRead> {
    const talk = this.talks.get(talkId)
    const reply = talk?.replies.get(replyId)
    if (!talk || !reply) {
      return { text: '', next: after, done: true, error: { message: NO_TALK, plain: true } }
    }
    talk.lastSeen = this.now()
    if (reply.text.length <= after && !reply.done) {
      await new Promise<void>((resume) => {
        const timer = setTimeout(resume, this.deps.readWaitMs ?? VOICE_CLAUDE_READ_WAIT_MS)
        timer.unref?.()
        reply.wake.push(() => {
          clearTimeout(timer)
          resume()
        })
      })
      talk.lastSeen = this.now()
    }
    const text = reply.text.slice(after)
    return {
      text,
      next: after + text.length,
      done: reply.done && reply.text.length <= after + text.length,
      ...(reply.done && reply.error ? { error: reply.error } : {}),
      ...(reply.done && reply.use ? { use: reply.use } : {})
    }
  }

  /** The voice service interrupted a reply (the person spoke again). */
  async cancel(talkId: string, replyId: string): Promise<void> {
    const talk = this.talks.get(talkId)
    const reply = talk?.replies.get(replyId)
    reply?.abort.abort()
    if (talk) {
      talk.lastSeen = this.now()
      // Only the newest question of the conversation is stopped by this: a cancel of an older reply reaches the server after a newer question
      // was asked (the cancel comes from a closed socket), and stopping the conversation now would drop that newer question, unanswered.
      if (reply?.live && !reply.done && talk.lastLive === replyId) {
        await talk.live?.interrupt()
      }
    }
  }

  /** The talk is over: the subscription is given back now. */
  async end(talkId: string): Promise<void> {
    const talk = this.talks.get(talkId)
    if (!talk) {
      return
    }
    this.stop(talk, 'The talk has ended.')
    this.talks.delete(talkId)
    await talk.lease.end()
  }

  /** The owner's CRM sign-in ended: the talks that ran on it end at once and hand their leases back with it. */
  async signInEnded(ended: ClaudeSubscriptionCredential): Promise<void> {
    await Promise.all(
      [...this.talks.values()]
        .filter((talk) => talk.credentialId === ended.id)
        .map((talk) => {
          // Only the same person signing in again keeps the talk: it waits for the new sign-in, which `checkSignIn` then follows.
          // A sign-out, an expiry, a refusal by the CRM, or no person known for the talk ends it at once, as before.
          if (
            ended.ending === 'signing-in-again' &&
            talk.userId !== undefined &&
            talk.stopped === null
          ) {
            if (!this.followSignIn(talk)) {
              talk.waitingForSignInUntil =
                this.now() + (this.deps.signInAgainMs ?? VOICE_CLAUDE_SIGN_IN_AGAIN_MS)
            }
            return Promise.resolve()
          }
          this.stop(talk, voiceClaudeMessage('not-signed-in', null, true))
          return talk.lease.end(ended)
        })
    )
  }

  /** The owner's current sign-in is another one of the same person (same user id): the talk goes on under it. */
  private followSignIn(talk: Talk): boolean {
    const now = this.deps.owner().credential
    if (!now || talk.userId === undefined || now.userId !== talk.userId) {
      return false
    }
    talk.credentialId = now.id
    talk.signedInAs = now
    talk.waitingForSignInUntil = null
    return true
  }

  /** Orca is stopping. */
  async dispose(): Promise<void> {
    if (this.sweeper) {
      clearInterval(this.sweeper)
      this.sweeper = null
    }
    await Promise.all([...this.talks.values()].map((talk) => this.end(talk.id)))
  }

  /** Marks a talk stopped, for good, with the words the person is told; replies in flight are cut. */
  private stop(talk: Talk, message: string): void {
    if (talk.stopped === null) {
      talk.stopped = message
    }
    if (talk.handover) {
      clearTimeout(talk.handover)
      talk.handover = null
    }
    talk.token = null
    talk.live?.close()
    talk.live = null
    for (const reply of talk.replies.values()) {
      // An answer that came to its end keeps it: stopping the talk after it does not turn it into a failure.
      if (!reply.done) {
        reply.abort.abort()
        reply.error ??= { message: talk.stopped, plain: true }
      }
      reply.done = true
      for (const resume of reply.wake.splice(0)) {
        resume()
      }
    }
  }

  /** The person signed out or another one signed in: this talk's sign-in is gone, and so is the talk. */
  private checkSignIn(talk: Talk): void {
    if (talk.stopped !== null) {
      return
    }
    const now = this.deps.owner().credential
    if (now?.id === talk.credentialId) {
      talk.waitingForSignInUntil = null
      return
    }
    // The same person's other (or new) valid sign-in is followed; another person's, a sign-out, or no sign-in in time ends the talk.
    if (this.followSignIn(talk)) {
      return
    }
    if (
      now === null &&
      talk.waitingForSignInUntil !== null &&
      this.now() < talk.waitingForSignInUntil
    ) {
      return
    }
    this.stop(talk, voiceClaudeMessage('not-signed-in', null, true))
    void talk.lease.end(talk.signedInAs).catch(() => {})
  }

  private checkIsolation(): Promise<boolean> {
    this.isolation ??= (this.deps.isolated ?? (() => probeVoiceClaudeIsolation(this.deps.reply)))()
    return this.isolation
  }

  /** Talks nobody asks about any more are ended and handed back, so a lost service cannot hold a subscription. */
  private keepSweeping(): void {
    if (this.sweeper) {
      return
    }
    this.sweeper = setInterval(() => {
      const quiet = this.now() - (this.deps.ttlMs ?? VOICE_CLAUDE_TTL_MS)
      for (const talk of [...this.talks.values()]) {
        this.checkSignIn(talk)
        if (talk.lastSeen < quiet) {
          this.stop(talk, 'The voice service stopped asking, so the talk ended.')
          this.talks.delete(talk.id)
          void talk.lease.end().catch(() => {})
        }
      }
      if (this.talks.size === 0 && this.sweeper) {
        clearInterval(this.sweeper)
        this.sweeper = null
      }
    }, this.deps.sweepMs ?? 10_000)
    this.sweeper.unref?.()
  }
}
