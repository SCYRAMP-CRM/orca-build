// The door through which the knowledge tree's overnight worker gets Claude's words. It is shut unless this computer's Orca folder holds
// `knowledge-worker.json` with `"on": true`, and it opens only for the one program Orca starts itself from that file:
//  - Orca makes a ticket for the program it starts and hands it over on the program's input. It is kept in memory only, every call needs
//    it, and it is worth nothing once that program has ended. A Claude token is never handed out at all: the worker gets words.
//  - The door keeps its own daily count, takes one reply at a time, and waits while a voice call is on or a subscription is getting full.
//  - Taking the file away, or `"on": false`, ends the program within a minute.

import type { ChildProcess } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { watch } from 'node:fs/promises'
import { constants, setPriority } from 'node:os'
import { spawnProcess } from '@orca/process-host'
import type { VoiceClaudeEffort, VoiceClaudeUse } from './voice-claude-reply'
import type {
  KnowledgeClaudeAsked,
  KnowledgeClaudeDoorDeps,
  KnowledgeClaudeTalks,
  Settings
} from './knowledge-claude-door-types'
import type { VoiceClaudeRead, VoiceClaudeStart, VoiceClaudeStatus } from './voice-claude-talks'
import {
  KNOWLEDGE_WORKER_FILE,
  KnowledgeWorkerUsage,
  readKnowledgeWorkerSettings
} from './knowledge-claude-door-state'

export {
  KNOWLEDGE_WORKER_FILE,
  KNOWLEDGE_DAILY_TOKENS,
  isKnowledgeModel
} from './knowledge-claude-door-state'

export type { KnowledgeClaudeAsked, KnowledgeClaudeDoorDeps, KnowledgeClaudeTalks }

/** The door waits once the week or the five hours of the subscription in use have reached this much. */
export const KNOWLEDGE_STOP_AT_PERCENT = 70

const CHECK_EVERY_MS = 60_000
const START_AGAIN_AFTER_MS = 10 * 60_000
const HOUR_MS = 60 * 60_000
/** The worker was built and tried with Claude's own default, which is medium; the voice's low would make its arranging and summaries thinner. */
export const KNOWLEDGE_CLAUDE_EFFORT: VoiceClaudeEffort = 'medium'
/** What a reply is taken to cost beyond its words until Claude says what it took. */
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

export class KnowledgeClaudeDoor {
  private child: ChildProcess | null = null
  private ticket: string | null = null
  private startAgainAt = 0
  private watcher: AbortController | null = null
  private retryWatch: ReturnType<typeof setTimeout> | null = null
  private restart: ReturnType<typeof setTimeout> | null = null
  private settingsGeneration = 0
  private readonly usage: KnowledgeWorkerUsage
  /** What the reply under way was taken to cost; null when none is under way. */
  private reserved: number | null = null

  constructor(private readonly deps: KnowledgeClaudeDoorDeps) {
    this.usage = new KnowledgeWorkerUsage(deps.folder, () => this.now())
  }

  private now(): number {
    return (this.deps.now ?? Date.now)()
  }

  /** Watch the opt-in file so an idle profile does not need a recurring probe. */
  begin(): void {
    const folder = this.deps.folder()
    if (this.watcher || !folder) {
      return
    }
    this.watcher = new AbortController()
    void this.watchSettings(folder, this.watcher.signal)
    void this.look().catch(() => {})
  }

  private async watchSettings(folder: string, signal: AbortSignal): Promise<void> {
    try {
      for await (const event of watch(folder, { persistent: false, signal })) {
        if (signal.aborted) {
          return
        }
        if (!event.filename || event.filename === KNOWLEDGE_WORKER_FILE) {
          await this.look()
        }
      }
    } catch {
      if (!signal.aborted) {
        this.retryWatch = setTimeout(() => {
          this.retryWatch = null
          void this.watchSettings(folder, signal)
          void this.look().catch(() => {})
        }, CHECK_EVERY_MS)
        this.retryWatch.unref()
      }
    }
  }

  /** A newer settings read or server shutdown takes precedence over a pending read. */
  async look(): Promise<void> {
    const generation = ++this.settingsGeneration
    const settings = await readKnowledgeWorkerSettings(this.deps.folder())
    if (generation !== this.settingsGeneration) {
      return
    }
    if (!settings) {
      this.stopWorker()
      return
    }
    await this.usage.ready()
    if (generation === this.settingsGeneration && !this.child) {
      if (this.now() >= this.startAgainAt) {
        try {
          this.launch(settings)
        } catch {
          this.startAgainAt = this.now() + START_AGAIN_AFTER_MS
          this.scheduleRestart()
        }
      } else {
        this.scheduleRestart()
      }
    }
  }

  close(): void {
    this.watcher?.abort()
    this.watcher = null
    if (this.retryWatch) {
      clearTimeout(this.retryWatch)
      this.retryWatch = null
    }
    this.settingsGeneration += 1
    this.stopWorker()
  }

  private stopWorker(): void {
    if (this.restart) {
      clearTimeout(this.restart)
      this.restart = null
    }
    const child = this.child
    this.shut()
    child?.kill()
  }

  private scheduleRestart(): void {
    if (!this.watcher || this.restart) {
      return
    }
    this.restart = setTimeout(
      () => {
        this.restart = null
        void this.look().catch(() => {})
      },
      Math.max(1, this.startAgainAt - this.now())
    )
    this.restart.unref()
  }

  async start(ticket: string): Promise<VoiceClaudeStart> {
    const settings = await this.activeSettings(ticket)
    const wait = this.waiting(0, settings.dailyTokens)
    return wait
      ? { ok: false, code: 'wait', message: wait.refused }
      : await this.deps.talks().start()
  }

  async status(ticket: string, talkId: string): Promise<VoiceClaudeStatus> {
    this.check(ticket)
    return this.deps.talks().status(talkId)
  }

  async ask(
    ticket: string,
    talkId: string,
    request: { system: string; prompt: string; model: string }
  ): Promise<KnowledgeClaudeAsked> {
    const settings = await this.activeSettings(ticket)
    const cost = Math.ceil((request.system.length + request.prompt.length) / 3) + REPLY_RESERVE
    const wait = this.waiting(cost, settings.dailyTokens)
    if (wait) {
      return wait
    }
    // Counted before the reply runs, so a reply that is cut or a stopped Orca never goes uncounted.
    this.reserved = cost
    this.usage.add(cost)
    try {
      await this.usage.saved()
      this.check(ticket)
      return await this.deps.talks().ask(talkId, { ...request, effort: KNOWLEDGE_CLAUDE_EFFORT })
    } catch (error) {
      this.replyEnded(undefined, false)
      this.usage.add(-cost)
      await this.usage.saved()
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
  async today(ticket: string): Promise<{ used: number; left: number; limit: number }> {
    const { dailyTokens: limit } = await this.activeSettings(ticket)
    await this.usage.saved()
    this.check(ticket)
    const used = this.usage.current().tokens
    return { used, left: Math.max(0, limit - used), limit }
  }

  /** The talk says a reply is over: with what it took, or without when it was cut; `full` when the subscription had no more. */
  replyEnded(use: VoiceClaudeUse | undefined, full: boolean): void {
    if (use && this.reserved !== null) {
      this.usage.add(use.tokensIn + use.tokensOut - this.reserved)
    }
    this.reserved = null
    const now = this.now()
    if ((use?.weekPercent ?? 0) >= KNOWLEDGE_STOP_AT_PERCENT) {
      this.usage.waitUntil(now + 24 * HOUR_MS)
    } else if (full || (use?.fiveHourPercent ?? 0) >= KNOWLEDGE_STOP_AT_PERCENT) {
      this.usage.waitUntil(now + HOUR_MS)
    }
  }

  private check(ticket: string): void {
    const given = Buffer.from(ticket)
    const held = Buffer.from(this.ticket ?? '')
    if (held.length === 0 || given.length !== held.length || !timingSafeEqual(given, held)) {
      throw new Error('Only the knowledge worker that Orca started may ask here.')
    }
  }

  private waiting(cost: number, limit: number): { refused: string; again: number } | null {
    const now = this.now()
    const count = this.usage.current()
    if (this.reserved !== null) {
      return { refused: 'One reply at a time.', again: now + 5_000 }
    }
    if (this.deps.callIsOn()) {
      return { refused: 'A voice call is on.', again: now + 5 * 60_000 }
    }
    if (count.waitUntil > now) {
      return { refused: 'The subscription is getting full.', again: count.waitUntil }
    }
    if (count.tokens + cost > limit) {
      return { refused: 'The daily limit is reached.', again: new Date(now).setHours(24, 0, 0, 0) }
    }
    return null
  }

  private async activeSettings(ticket: string): Promise<Settings> {
    this.check(ticket)
    const settings = await readKnowledgeWorkerSettings(this.deps.folder())
    this.check(ticket)
    if (!settings) {
      this.stopWorker()
      throw new Error('Only the knowledge worker that Orca started may ask here.')
    }
    return settings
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
        this.scheduleRestart()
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
}
