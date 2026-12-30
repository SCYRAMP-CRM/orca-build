import { randomBytes } from 'node:crypto'
import type { ClaudeSubscriptionCredential } from './claude-subscription-broker-client'
import {
  VoiceClaudeLease,
  voiceClaudeMessage,
  type VoiceClaudeLeaseStart
} from './voice-claude-lease'
import { probeVoiceClaudeIsolation } from './voice-claude-reply'

import {
  VOICE_CLAUDE_CALL_OPEN,
  VOICE_CLAUDE_CALL_MOVED,
  TALK_ENDED,
  VOICE_CLAUDE_HANDOVER_MS,
  type VoiceClaudeCaller,
  VOICE_CLAUDE_TTL_MS,
  VOICE_CLAUDE_SIGN_IN_AGAIN_MS,
  type VoiceClaudeTalksDeps,
  type VoiceClaudeStart,
  type VoiceClaudeStatus,
  type Talk,
  NOT_SIGNED_IN,
  CHOSE_LOCAL,
  NO_TALK
} from './voice-claude-talk-state'

export abstract class VoiceClaudeLifecycle {
  protected readonly talks = new Map<string, Talk>()
  private sweeper: ReturnType<typeof setTimeout> | null = null
  private isolation: Promise<boolean> | null = null

  constructor(protected readonly deps: VoiceClaudeTalksDeps) {}

  protected now(): number {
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
    const owner = await this.deps.owner()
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
    if ((await this.deps.source()) === 'local') {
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
    for (const older of this.talks.values()) {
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
        credential: async () => {
          const now = (await this.deps.owner()).credential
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
  async status(talkId: string): Promise<VoiceClaudeStatus> {
    const talk = this.talks.get(talkId)
    if (!talk) {
      return { state: 'unknown', message: NO_TALK }
    }
    talk.lastSeen = this.now()
    await this.checkSignIn(talk)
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
  protected handedOver(talk: Talk): void {
    if (talk.handover && [...talk.replies.values()].every((reply) => reply.done || reply.hold)) {
      this.stop(talk, VOICE_CLAUDE_CALL_MOVED)
    }
  }

  /** The talk, when a Claude process may be started or asked for it now; refuses with a plain message otherwise. */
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
        .map(async (talk) => {
          // Only the same person signing in again keeps the talk: it waits for the new sign-in, which `checkSignIn` then follows.
          // A sign-out, an expiry, a refusal by the CRM, or no person known for the talk ends it at once, as before.
          if (
            ended.ending === 'signing-in-again' &&
            talk.userId !== undefined &&
            talk.stopped === null
          ) {
            if (!(await this.followSignIn(talk))) {
              talk.waitingForSignInUntil =
                this.now() + (this.deps.signInAgainMs ?? VOICE_CLAUDE_SIGN_IN_AGAIN_MS)
            }
            return
          }
          this.stop(talk, voiceClaudeMessage('not-signed-in', null, true))
          return talk.lease.end(ended)
        })
    )
  }

  /** The owner's current sign-in is another one of the same person (same user id): the talk goes on under it. */
  private async followSignIn(talk: Talk): Promise<boolean> {
    const now = (await this.deps.owner()).credential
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
      clearTimeout(this.sweeper)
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
  protected async checkSignIn(talk: Talk): Promise<void> {
    if (talk.stopped !== null) {
      return
    }
    const now = (await this.deps.owner()).credential
    if (now?.id === talk.credentialId) {
      talk.waitingForSignInUntil = null
      return
    }
    // The same person's other (or new) valid sign-in is followed; another person's, a sign-out, or no sign-in in time ends the talk.
    if (await this.followSignIn(talk)) {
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

  protected checkIsolation(): Promise<boolean> {
    this.isolation ??= (this.deps.isolated ?? (() => probeVoiceClaudeIsolation(this.deps.reply)))()
    return this.isolation
  }

  /** Talks nobody asks about any more are ended and handed back, so a lost service cannot hold a subscription. */
  private keepSweeping(): void {
    if (this.sweeper) {
      return
    }
    this.sweeper = setTimeout(async () => {
      const current = this.sweeper
      try {
        const quiet = this.now() - (this.deps.ttlMs ?? VOICE_CLAUDE_TTL_MS)
        // Membership may change while the sign-in read is in flight. Sweep only this snapshot.
        const activeAtStart = Array.from(this.talks.values())
        for (const talk of activeAtStart) {
          await this.checkSignIn(talk)
          if (talk.lastSeen < quiet) {
            this.stop(talk, 'The voice service stopped asking, so the talk ended.')
            this.talks.delete(talk.id)
            void talk.lease.end().catch(() => {})
          }
        }
      } finally {
        // Only the current sweep may rearm. A disposed or empty service needs no timer.
        if (this.sweeper === current) {
          this.sweeper = null
          if (this.talks.size) {
            this.keepSweeping()
          }
        }
      }
    }, this.deps.sweepMs ?? 10_000)
    this.sweeper.unref?.()
  }
}
