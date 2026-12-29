// One locked-down Claude that stays open for a whole voice call, on the talk's lent token. The program starts once, the chat is read
// once, and every turn adds only what is new, so nothing is started, read or thought about again while the owner waits.
// The lock-down is the one of a single reply (voice-claude-reply.ts): no tools, no MCP, no settings, nothing kept on disk, the token
// in this one process's environment only. What is new is the way in: messages as JSON lines on standard input, the documented
// "streaming input" of the Claude program.

import type { ChildProcess } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import {
  isVoiceClaudeLockedDown,
  spawnVoiceClaude,
  voiceClaudeEnv,
  voiceClaudeLimit,
  VOICE_CLAUDE_ARGS,
  VOICE_CLAUDE_EFFORT,
  VOICE_CLAUDE_MODEL,
  VoiceReplyRefused,
  type VoiceClaudeEffort,
  type VoiceClaudeEvent,
  type VoiceClaudeReplyDeps
} from './voice-claude-reply'

/** How long the program may take to start before the session counts as not opened. */
const OPEN_MS = 15_000
/** How long one answer may take, and how long a stopped answer may take to say that it stopped. */
const TURN_MS = 45_000
const STOP_MS = 1_500

export type VoiceClaudeSessionRequest = {
  token: string
  system: string
  effort?: VoiceClaudeEffort
  model?: string
  /** How long one answer may take before the session is given up (tests make it short). */
  turnMs?: number
  /** The subscription's allowance is used up (`resetsAt` in ms where Claude said). */
  onLimit: (resetsAt: number | undefined) => void
  /** The program ended without being asked to. */
  onGone?: () => void
}

type Turn = {
  onText: (text: string) => void
  resolve: (reply: { text: string }) => void
  reject: (error: Error) => void
  text: string
  stopped: boolean
  timer: ReturnType<typeof setTimeout>
}

export class VoiceClaudeSession {
  private readonly child: ChildProcess
  private model: string
  private turn: Turn | null = null
  /** What the session was told without being asked (the chat, a job that ended): it goes at the start of the next question, in the same
   *  message. The program ends a message that is not a question with a result of its own, which would be taken for the end of a question
   *  written after it; so no such message is ever written. */
  private kept: string[] = []
  /** Counts every question and every interrupt: a question that finds the count moved when it gets its turn was dropped. */
  private asked = 0
  private unread = ''
  private serial = 0
  private readonly controls = new Map<string, (ok: boolean) => void>()
  private idle: (() => void)[] = []
  private gone: Error | null = null
  private closing = false
  /** The program has said what it runs with, and it was the lock-down. Until then no word of it is passed on. */
  private checked = false
  /** Resolves once the program is ready for words; rejects when it did not start. */
  readonly opened: Promise<void>

  constructor(
    private readonly request: VoiceClaudeSessionRequest,
    deps: VoiceClaudeReplyDeps
  ) {
    this.model = request.model ?? VOICE_CLAUDE_MODEL
    const { command, prefixArgs = [] } = deps.program()
    mkdirSync(deps.workDir, { recursive: true })
    this.child = (deps.spawn ?? spawnVoiceClaude)(
      command,
      [
        ...prefixArgs,
        ...VOICE_CLAUDE_ARGS,
        '--input-format',
        'stream-json',
        '--model',
        this.model,
        '--effort',
        request.effort ?? VOICE_CLAUDE_EFFORT,
        '--system-prompt',
        request.system
      ],
      {
        env: voiceClaudeEnv(deps, request.token),
        cwd: deps.workDir,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore']
      }
    )
    this.child.stdin?.on('error', () => this.lost())
    this.child.stdout?.on('data', (data) => this.read(String(data)))
    this.child.on('error', () => this.lost())
    this.child.on('close', () => this.lost())
    this.opened = this.control({ subtype: 'initialize' }, OPEN_MS).then((ok) => {
      if (!ok) {
        this.close()
        throw this.gone ?? new Error('Claude did not start')
      }
    })
    this.opened.catch(() => {})
  }

  /** Text Claude is told without answering: the chat so far, a job that ended. It is read together with the next turn. */
  note(text: string): void {
    if (text.trim()) {
      this.kept.push(text)
    }
  }

  /** The owner's words (with whatever is new before them). One answer at a time: an answer still being written is stopped first. */
  async ask(
    text: string,
    onText: (text: string) => void
  ): Promise<{ text: string; dropped?: true }> {
    const mine = ++this.asked
    await this.opened
    while (this.turn && !this.gone) {
      await this.stopTurn()
    }
    if (this.gone) {
      throw this.gone
    }
    // Nothing is awaited from here to the write: a newer question, or an interrupt, that came while this one waited has moved the
    // count, and this one then writes nothing (the program was still starting, or an answer was being stopped).
    if (mine !== this.asked) {
      return { text: '', dropped: true }
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        // An answer that never ends leaves a session nobody can trust: it is closed, and the caller opens another.
        this.fail(new Error('Claude did not answer'))
      }, this.request.turnMs ?? TURN_MS)
      timer.unref?.()
      this.turn = { onText, resolve, reject, text: '', stopped: false, timer }
      // What was told since the last question, an empty line, then the question: one message, one result.
      const told = this.kept.splice(0)
      this.write(told.length > 0 ? `${told.join('\n\n')}\n\n${text}` : text, true)
    })
  }

  /** Stops the answer being written, and drops a question that has not been written yet; no word comes after this call. Resolves
   *  when the session takes words again. */
  async interrupt(): Promise<void> {
    this.asked += 1
    await this.stopTurn()
  }

  private async stopTurn(): Promise<void> {
    const turn = this.turn
    if (!turn || this.gone) {
      return
    }
    if (!turn.stopped) {
      turn.stopped = true
      void this.control({ subtype: 'interrupt' }, STOP_MS)
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.idle = this.idle.filter((each) => each !== done)
        this.fail(new Error('Claude did not stop'))
        resolve()
      }, STOP_MS)
      const done = (): void => {
        clearTimeout(timer)
        resolve()
      }
      this.idle.push(done)
    })
  }

  /**
   * The model for the next answer, in this very program: it keeps the whole conversation and the effort. The program says the new
   * model in its next `init` line, which the lock-down check then expects. A switch it refuses changes nothing.
   */
  async setModel(model: string): Promise<{ model: string; changed: boolean }> {
    await this.opened
    if (this.gone) {
      throw this.gone
    }
    if (model === this.model) {
      return { model, changed: false }
    }
    const was = this.model
    // Expected from now on: the program's reply may come before the next init line, never after it.
    this.model = model
    const ok = await this.control({ subtype: 'set_model', model }, STOP_MS)
    if (!ok) {
      this.model = was
      return { model: was, changed: false }
    }
    return { model, changed: true }
  }

  /** Resolves when no answer is being written. */
  async quiet(): Promise<void> {
    if (this.turn && !this.gone) {
      await new Promise<void>((resolve) => this.idle.push(resolve))
    }
  }

  get usable(): boolean {
    return this.gone === null
  }

  /** The call is over: the program is ended, and with it everything it held in memory. */
  close(): void {
    this.closing = true
    this.fail(new Error('The session is closed'))
  }

  private write(text: string, answer: boolean): void {
    this.send({
      type: 'user',
      message: { role: 'user', content: text },
      parent_tool_use_id: null,
      // The words go in as they are: no file is looked up for an "@name", no slash command is run.
      client_composed: true,
      ...(answer ? {} : { shouldQuery: false })
    })
  }

  private send(message: object): void {
    if (!this.gone) {
      this.child.stdin?.write(`${JSON.stringify(message)}\n`)
    }
  }

  private control(request: object, limitMs: number): Promise<boolean> {
    const id = `orca-${++this.serial}`
    return new Promise((resolve) => {
      const timer = setTimeout(() => settle(false), limitMs)
      const settle = (ok: boolean): void => {
        clearTimeout(timer)
        this.controls.delete(id)
        resolve(ok)
      }
      this.controls.set(id, settle)
      this.send({ type: 'control_request', request_id: id, request })
    })
  }

  private read(data: string): void {
    const lines = (this.unread + data).split('\n')
    this.unread = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.trim()) {
        continue
      }
      try {
        this.event(JSON.parse(line))
      } catch {
        // Not a line for us.
      }
    }
  }

  private event(event: VoiceClaudeEvent): void {
    if (event.type === 'control_response') {
      this.controls.get(event.response?.request_id)?.(event.response?.subtype === 'success')
    } else if (event.subtype === 'init') {
      if (!isVoiceClaudeLockedDown(event, this.model)) {
        this.fail(new Error('Claude setup was not the locked-down one'))
        return
      }
      this.checked = true
    } else if (event.type === 'rate_limit_event') {
      const limit = voiceClaudeLimit(event)
      if (limit) {
        this.request.onLimit(limit.resetsAt)
        this.fail(new VoiceReplyRefused('The Claude subscription allowance is used up.'))
      }
    } else if (event.type === 'stream_event') {
      const delta = event.event?.type === 'content_block_delta' ? event.event.delta : null
      if (delta?.type === 'text_delta' && this.checked && this.turn && !this.turn.stopped) {
        const text = String(delta.text ?? '')
        this.turn.text += text
        this.turn.onText(text)
      }
    } else if (event.type === 'result') {
      this.finish(event)
    }
  }

  private finish(result: VoiceClaudeEvent): void {
    const turn = this.turn
    if (!turn) {
      return
    }
    this.turn = null
    clearTimeout(turn.timer)
    if (turn.stopped || (!result.is_error && result.subtype === 'success')) {
      if (
        this.checked &&
        !turn.stopped &&
        !turn.text &&
        typeof result.result === 'string' &&
        result.result
      ) {
        turn.text = result.result
        turn.onText(turn.text)
      }
      turn.resolve({ text: turn.text })
    } else {
      turn.reject(
        result.api_error_status === 403
          ? new VoiceReplyRefused('Claude refused the request (HTTP 403).')
          : new Error('Claude did not answer')
      )
    }
    this.rested()
  }

  private rested(): void {
    for (const done of this.idle.splice(0)) {
      done()
    }
  }

  private lost(): void {
    const surprise = !this.gone && !this.closing
    this.fail(new Error('Claude ended'))
    if (surprise) {
      this.request.onGone?.()
    }
  }

  private fail(error: Error): void {
    if (this.gone) {
      return
    }
    this.gone = error
    this.child.kill()
    const turn = this.turn
    this.turn = null
    if (turn) {
      clearTimeout(turn.timer)
      if (turn.stopped) {
        turn.resolve({ text: turn.text })
      } else {
        turn.reject(error)
      }
    }
    for (const settle of this.controls.values()) {
      settle(false)
    }
    this.rested()
  }
}
