// The door through which the knowledge tree's overnight worker gets Claude's words. It is shut unless this computer's Orca folder holds
// `knowledge-worker.json` with `"on": true`, and it opens only for the one program Orca starts itself from that file:
//  - Orca makes a ticket for the program it starts and hands it over on the program's input. It is kept in memory only, every call needs
//    it, and it is worth nothing once that program has ended. A Claude token is never handed out at all: the worker gets words.
//  - The door keeps its own daily count, takes one reply at a time, and waits while a voice call is on or a subscription is getting full.
//  - Taking the file away, or `"on": false`, ends the program within a minute.

import type { ChildProcess } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { constants, setPriority } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { spawnProcess } from '@orca/process-host'
import type { VoiceClaudeEffort, VoiceClaudeUse } from './voice-claude-reply'
import type { VoiceClaudeRead, VoiceClaudeStart, VoiceClaudeStatus } from './voice-claude-talks'

export const KNOWLEDGE_WORKER_FILE = 'knowledge-worker.json'
/** The most a day may ever take, whatever the file says; the file can only ask for less. */
export const KNOWLEDGE_DAILY_TOKENS = 400_000
/** The door waits once the week or the five hours of the subscription in use have reached this much. */
export const KNOWLEDGE_STOP_AT_PERCENT = 70

const CHECK_EVERY_MS = 60_000
const START_AGAIN_AFTER_MS = 10 * 60_000
const HOUR_MS = 60 * 60_000
/** What a reply is taken to cost beyond its words until Claude says what it took. */
/** The worker was built and tried with Claude's own default, which is medium; the voice's low would make its arranging and summaries thinner. */
export const KNOWLEDGE_CLAUDE_EFFORT: VoiceClaudeEffort = 'medium'
const REPLY_RESERVE = 4_000
/** All the worker sees of Orca's own surroundings: enough to run, and nothing that could hold a secret. */
const PASSED_ON = [
  'PATH',
  'Path',
  'SystemRoot',
  'windir',
  'TEMP',
  'TMP',
  'HOME',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'ORCA_USER_DATA'
]

type Settings = {
  program?: string
  script: string
  args: string[]
  models: { small: string; large: string }
  dailyTokens: number
}
type Count = { day: string; tokens: number; waitUntil: number }

export type KnowledgeClaudeAsked = { replyId: string } | { refused: string; again: number }

export type KnowledgeClaudeTalks = {
  start: () => Promise<VoiceClaudeStart>
  status: (talkId: string) => VoiceClaudeStatus
  ask: (
    talkId: string,
    request: { system: string; prompt: string; model: string; effort: VoiceClaudeEffort }
  ) => Promise<{ replyId: string }>
  read: (talkId: string, replyId: string, after: number) => Promise<VoiceClaudeRead>
  end: (talkId: string) => Promise<void>
  dispose: () => Promise<void>
}

export type KnowledgeClaudeDoorDeps = {
  /** Orca's own data folder, or null when it has none (then the door stays shut). */
  folder: () => string | null
  talks: () => KnowledgeClaudeTalks
  /** A voice call is on: the worker waits. */
  callIsOn: () => boolean
  now?: () => number
  spawn?: typeof spawnProcess
}

const words = (value: unknown): value is string => typeof value === 'string' && value.length > 0

/** Only Claude's small and middle models may be named for the worker. */
export const isKnowledgeModel = (model: string): boolean =>
  /^claude-(?:haiku|sonnet)-[\d-]+$/.test(model)

export class KnowledgeClaudeDoor {
  private child: ChildProcess | null = null
  private ticket: string | null = null
  private startAgainAt = 0
  private timer: ReturnType<typeof setInterval> | null = null
  private count: Count | null = null
  /** What the reply under way was taken to cost; null when none is under way. */
  private reserved: number | null = null

  constructor(private readonly deps: KnowledgeClaudeDoorDeps) {}

  private now(): number {
    return (this.deps.now ?? Date.now)()
  }

  /** From Orca's start on, looks at the file once a minute. Without the file nothing else ever happens. */
  begin(): void {
    if (this.timer || this.deps.folder() === null) {
      return
    }
    this.look()
    this.timer = setInterval(() => this.look(), CHECK_EVERY_MS)
    this.timer.unref?.()
  }

  /** Starts the worker when it is asked for and not running, and ends it when it is no longer asked for. */
  look(): void {
    const settings = this.settings()
    if (!settings) {
      this.close()
    } else if (!this.child && this.now() >= this.startAgainAt) {
      this.launch(settings)
    }
  }

  /** Orca is stopping, or the worker is no longer asked for. */
  close(): void {
    this.child?.kill()
    this.shut()
  }

  async start(ticket: string): Promise<VoiceClaudeStart> {
    this.check(ticket)
    const wait = this.waiting(0)
    return wait
      ? { ok: false, code: 'wait', message: wait.refused }
      : await this.deps.talks().start()
  }

  status(ticket: string, talkId: string): VoiceClaudeStatus {
    this.check(ticket)
    return this.deps.talks().status(talkId)
  }

  async ask(
    ticket: string,
    talkId: string,
    request: { system: string; prompt: string; model: string }
  ): Promise<KnowledgeClaudeAsked> {
    this.check(ticket)
    const cost = Math.ceil((request.system.length + request.prompt.length) / 3) + REPLY_RESERVE
    const wait = this.waiting(cost)
    if (wait) {
      return wait
    }
    // Counted before the reply runs, so a reply that is cut or a stopped Orca never goes uncounted.
    this.reserved = cost
    this.add(cost)
    try {
      return await this.deps.talks().ask(talkId, { ...request, effort: KNOWLEDGE_CLAUDE_EFFORT })
    } catch (error) {
      this.replyEnded(undefined, false)
      this.add(-cost)
      throw error
    }
  }

  async read(
    ticket: string,
    talkId: string,
    replyId: string,
    after: number
  ): Promise<VoiceClaudeRead> {
    this.check(ticket)
    return await this.deps.talks().read(talkId, replyId, after)
  }

  async end(ticket: string, talkId: string): Promise<void> {
    this.check(ticket)
    await this.deps.talks().end(talkId)
  }

  /** Used and left today, for the worker's own small log. */
  today(ticket: string): { used: number; left: number; limit: number } {
    this.check(ticket)
    const limit = this.settings()?.dailyTokens ?? 0
    const used = this.counted().tokens
    return { used, left: Math.max(0, limit - used), limit }
  }

  /** The talk says a reply is over: with what it took, or without when it was cut; `full` when the subscription had no more. */
  replyEnded(use: VoiceClaudeUse | undefined, full: boolean): void {
    if (use && this.reserved !== null) {
      this.add(use.tokensIn + use.tokensOut - this.reserved)
    }
    this.reserved = null
    const now = this.now()
    if ((use?.weekPercent ?? 0) >= KNOWLEDGE_STOP_AT_PERCENT) {
      this.waitUntil(now + 24 * HOUR_MS)
    } else if (full || (use?.fiveHourPercent ?? 0) >= KNOWLEDGE_STOP_AT_PERCENT) {
      this.waitUntil(now + HOUR_MS)
    }
  }

  private check(ticket: string): void {
    const given = Buffer.from(ticket)
    const held = Buffer.from(this.ticket ?? '')
    if (held.length === 0 || given.length !== held.length || !timingSafeEqual(given, held)) {
      throw new Error('Only the knowledge worker that Orca started may ask here.')
    }
  }

  private waiting(cost: number): { refused: string; again: number } | null {
    const now = this.now()
    const count = this.counted()
    if (this.reserved !== null) {
      return { refused: 'One reply at a time.', again: now + 5_000 }
    }
    if (this.deps.callIsOn()) {
      return { refused: 'A voice call is on.', again: now + 5 * 60_000 }
    }
    if (count.waitUntil > now) {
      return { refused: 'The subscription is getting full.', again: count.waitUntil }
    }
    if (count.tokens + cost > (this.settings()?.dailyTokens ?? 0)) {
      return { refused: 'The daily limit is reached.', again: new Date(now).setHours(24, 0, 0, 0) }
    }
    return null
  }

  private settings(): Settings | null {
    const folder = this.deps.folder()
    if (!folder) {
      return null
    }
    try {
      const file: unknown = JSON.parse(readFileSync(join(folder, KNOWLEDGE_WORKER_FILE), 'utf8'))
      const { on, program, script, args, models, dailyTokens } = file as Record<string, unknown>
      const { small, large } = (models ?? {}) as Record<string, unknown>
      if (
        on !== true ||
        !words(script) ||
        !isAbsolute(script) ||
        !words(small) ||
        !words(large) ||
        !isKnowledgeModel(small) ||
        !isKnowledgeModel(large)
      ) {
        return null
      }
      const asked = typeof dailyTokens === 'number' && dailyTokens >= 0 ? dailyTokens : 0
      return {
        ...(words(program) && isAbsolute(program) ? { program } : {}),
        script,
        args: Array.isArray(args) ? args.filter(words) : [],
        models: { small, large },
        dailyTokens: Math.min(asked, KNOWLEDGE_DAILY_TOKENS)
      }
    } catch {
      // No file, or one that cannot be read: the door stays shut.
      return null
    }
  }

  private launch(settings: Settings): void {
    const env: NodeJS.ProcessEnv = { ELECTRON_RUN_AS_NODE: '1' }
    for (const name of PASSED_ON) {
      if (process.env[name] !== undefined) {
        env[name] = process.env[name]
      }
    }
    const child = (this.deps.spawn ?? spawnProcess)({
      program: settings.program ?? process.execPath,
      args: [settings.script, ...settings.args],
      env,
      stdio: ['pipe', 'ignore', 'ignore']
    })
    this.startAgainAt = this.now() + START_AGAIN_AFTER_MS
    this.child = child
    this.ticket = randomBytes(32).toString('base64url')
    const gone = (): void => {
      if (this.child === child) {
        this.shut()
      }
    }
    child.once('error', gone)
    child.once('exit', gone)
    // A worker that ended before it read its ticket.
    child.stdin?.on('error', () => {})
    // Its input stays open: when Orca goes away, however suddenly, the input ends and so does the worker.
    child.stdin?.write(`${JSON.stringify({ ticket: this.ticket, models: settings.models })}\n`)
    try {
      if (child.pid !== undefined) {
        setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL)
      }
    } catch {
      // It runs at the usual priority then.
    }
  }

  private shut(): void {
    const ran = this.child !== null
    this.child = null
    this.ticket = null
    if (ran) {
      this.startAgainAt = this.now() + START_AGAIN_AFTER_MS
      void this.deps
        .talks()
        .dispose()
        .catch(() => {})
    }
  }

  private file(): string | null {
    const folder = this.deps.folder()
    return folder ? join(folder, 'knowledge-claude', 'use.json') : null
  }

  private counted(): Count {
    const day = new Date(this.now()).toLocaleDateString('sv')
    if (!this.count) {
      this.count = { day, tokens: 0, waitUntil: 0 }
      try {
        const kept = JSON.parse(readFileSync(this.file() ?? '', 'utf8')) as Partial<Count>
        if (typeof kept.day === 'string' && Number.isFinite(kept.tokens)) {
          this.count = {
            day: kept.day,
            tokens: Number(kept.tokens),
            waitUntil: Number(kept.waitUntil) || 0
          }
        }
      } catch {
        // Nothing counted yet.
      }
    }
    if (this.count.day !== day) {
      this.count = { ...this.count, day, tokens: 0 }
    }
    return this.count
  }

  private add(tokens: number): void {
    const count = this.counted()
    count.tokens = Math.max(0, count.tokens + tokens)
    this.keep()
  }

  private waitUntil(at: number): void {
    const count = this.counted()
    count.waitUntil = Math.max(count.waitUntil, at)
    this.keep()
  }

  /** Numbers and a date, nothing else. */
  private keep(): void {
    const file = this.file()
    if (!file) {
      return
    }
    try {
      mkdirSync(join(file, '..'), { recursive: true })
      writeFileSync(`${file}.new`, JSON.stringify(this.count))
      renameSync(`${file}.new`, file)
    } catch {
      // The count goes on in memory.
    }
  }
}
