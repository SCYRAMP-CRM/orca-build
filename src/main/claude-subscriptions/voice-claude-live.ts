// The one conversation of a voice call: a kept-open Claude (voice-claude-session.ts) that outlives the token it began on. When the
// subscription moves, fills up or the program is lost, a new session is opened with the same instructions, the same chat and what was
// said in the call since, and the answer that was cut before its first word is asked again there. The caller sees words, no break.

import {
  VoiceReplyRefused,
  type VoiceClaudeEffort,
  type VoiceClaudeReplyDeps
} from './voice-claude-reply'
import { VoiceClaudeSession } from './voice-claude-session'

/** What of the call a new session is told: the last turns, each cut to a length nobody speaks. */
const KEPT_TURNS = 40
const KEPT_CHARS = 4_000

/** A turn's start holds the newest news of the chat and its end the owner's words: of a long one the middle goes. */
const kept = (text: string): string =>
  text.length > KEPT_CHARS
    ? `${text.slice(0, KEPT_CHARS / 2)}\n[...]\n${text.slice(-KEPT_CHARS / 2)}`
    : text

export type VoiceClaudeLiveRequest = {
  system: string
  first: string
  effort?: VoiceClaudeEffort
  model?: string
  /** How long one answer may take before the session is given up (tests make it short). */
  turnMs?: number
}

export type VoiceClaudeLiveDeps = {
  /** The talk's token now, or null when it holds none. */
  token: () => string | null
  /** A move to another subscription that is under way; an answer waits for it. */
  moving: () => Promise<void> | null
  onLimit: (resetsAt: number | undefined) => void
  reply: VoiceClaudeReplyDeps
  open?: (token: string, onLimit: (resetsAt: number | undefined) => void) => VoiceClaudeSession
}

export class VoiceClaudeLive {
  private session: { token: string; it: VoiceClaudeSession } | null = null
  private readonly past: { owner?: string; voice?: string; note?: string }[] = []
  private ended = false
  /** The model new sessions open with, and the one the open session was last told to use. */
  private model: string | undefined
  /** Counts every question and interrupt: a question that waited for a move and finds it changed was stopped, and asks nothing. */
  private said = 0

  constructor(
    private readonly request: VoiceClaudeLiveRequest,
    private readonly deps: VoiceClaudeLiveDeps
  ) {
    this.model = request.model
    this.ready()
  }

  /** Told, not answered. */
  note(text: string): void {
    this.remember({ note: text })
    if (this.session?.it.usable) {
      this.session.it.note(text)
    }
  }

  async say(text: string, onText: (text: string) => void): Promise<void> {
    let spoken = ''
    const mine = ++this.said
    for (let tries = 0; ; tries += 1) {
      await this.deps.moving()
      if (mine !== this.said) {
        return // stopped, or followed by a newer question, while it waited: nothing is asked and nothing is kept of it
      }
      const session = this.ready()
      const asked = this.deps.token()
      try {
        const answer = await session.ask(text, (piece) => {
          spoken += piece
          onText(piece)
        })
        if (answer.dropped) {
          return // the session was starting or stopping an answer and a newer question or an interrupt came first
        }
        break
      } catch (error) {
        // Asked again once on a fresh session, and only while the owner has heard nothing of this answer.
        if (tries > 0 || spoken || this.ended || this.deps.token() === null) {
          throw error
        }
        await this.deps.moving()
        // A refusal belongs to the subscription it came from: only another one is worth asking.
        if (error instanceof VoiceReplyRefused && this.deps.token() === asked) {
          throw error
        }
      }
    }
    this.remember({ owner: text, voice: spoken })
  }

  async interrupt(): Promise<void> {
    this.said += 1
    await this.session?.it.interrupt()
  }

  /** The model from the next answer on. When the open program refuses the switch the old model stays and is said back. */
  async setModel(model: string): Promise<{ model: string; changed: boolean }> {
    const held = this.session
    if (held?.it.usable) {
      const now = await held.it.setModel(model)
      if (!now.changed) {
        return now
      }
    }
    // A session opened later (a move, a lost program) starts on the model chosen last.
    this.model = model
    return { model, changed: true }
  }

  /** The talk has another token: the next answer comes from a session on it, opened now so that nobody waits for its start. */
  tokenChanged(): void {
    if (!this.ended && this.deps.token() !== null) {
      this.ready()
    }
  }

  close(): void {
    this.ended = true
    this.session?.it.close()
    this.session = null
    this.past.length = 0
  }

  private remember(entry: { owner?: string; voice?: string; note?: string }): void {
    this.past.push(entry)
    this.past.splice(0, Math.max(0, this.past.length - KEPT_TURNS))
  }

  /** The session for the token held now; a lost one, or one on an older token, is replaced. */
  private ready(): VoiceClaudeSession {
    const token = this.deps.token()
    if (this.ended || token === null) {
      throw new VoiceReplyRefused('No Claude subscription is held for this talk.')
    }
    const held = this.session
    if (held?.it.usable && held.token === token) {
      return held.it
    }
    const it = this.deps.open
      ? this.deps.open(token, this.deps.onLimit)
      : new VoiceClaudeSession(
          {
            token,
            system: this.request.system,
            ...(this.request.effort ? { effort: this.request.effort } : {}),
            ...(this.model ? { model: this.model } : {}),
            ...(this.request.turnMs ? { turnMs: this.request.turnMs } : {}),
            onLimit: this.deps.onLimit
          },
          this.deps.reply
        )
    this.session = { token, it }
    it.note(this.request.first)
    if (this.past.length > 0) {
      it.note(this.story())
    }
    if (held) {
      // An answer still being spoken from the old session is finished there first.
      void held.it.quiet().then(() => held.it.close())
    }
    return it
  }

  private story(): string {
    const lines = this.past.flatMap((each) => [
      ...(each.note ? [each.note] : []),
      ...(each.owner ? [`The owner: ${kept(each.owner)}`] : []),
      ...(each.voice ? [`You: ${kept(each.voice)}`] : [])
    ])
    return `What was said in this call until now:\n${lines.join('\n')}`
  }
}
