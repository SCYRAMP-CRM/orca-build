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
import { mkdir } from 'node:fs/promises'
import { VoiceClaudeLive, type VoiceClaudeLiveRequest } from './voice-claude-live'
import {
  runVoiceClaudeReply,
  VoiceReplyRefused,
  type VoiceClaudeEffort
} from './voice-claude-reply'

import {
  VOICE_CLAUDE_READ_WAIT_MS,
  VOICE_CLAUDE_HOLD_MS,
  type VoiceClaudeRead,
  type Reply,
  type Talk,
  NO_PREPARED_REPLY,
  SIGNING_IN_AGAIN,
  NO_TALK,
  CONVERSATION_NOT_OPEN
} from './voice-claude-talk-state'

import { VoiceClaudeLifecycle } from './voice-claude-lifecycle'
export {
  VOICE_CLAUDE_CALL_OPEN,
  VOICE_CLAUDE_CALL_MOVED,
  type VoiceClaudeCaller,
  VOICE_CLAUDE_TTL_MS,
  VOICE_CLAUDE_READ_WAIT_MS,
  VOICE_CLAUDE_HOLD_MS,
  VOICE_CLAUDE_SIGN_IN_AGAIN_MS,
  type VoiceClaudeOwner,
  type VoiceClaudeTalksDeps,
  type VoiceClaudeStart,
  type VoiceClaudeStatus,
  type VoiceClaudeRead,
  CONVERSATION_NOT_OPEN
} from './voice-claude-talk-state'

export class VoiceClaudeTalks extends VoiceClaudeLifecycle {
  private async mayAsk(talkId: string): Promise<Talk & { token: string }> {
    const talk = this.talks.get(talkId)
    if (!talk) {
      throw new VoiceReplyRefused(NO_TALK)
    }
    talk.lastSeen = this.now()
    await this.checkSignIn(talk)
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
    let talk = await this.mayAsk(talkId)
    if (!this.deps.openLive) {
      await mkdir(this.deps.reply.workDir, { recursive: true })
      talk = await this.mayAsk(talkId)
    }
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
    await this.checkSignIn(talk)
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
}
