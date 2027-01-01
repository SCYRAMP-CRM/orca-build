// One look at a time: each tick reads the launcher's record and what is wanted, then does at most
// one thing. The caller sleeps for the time the tick answers with.

import type { WatchdogActionResult, WatchdogHost, WatchdogServerRecord } from './watchdog-host'
import { createSideServiceCheck } from './watchdog-side-services'
import { endLeftovers, tellOwnerOfFailedStarts } from './watchdog-after-failure'
import { isTickGap, judgeSilence, stampOf, type WatchdogTiming } from './watchdog-policy'
import { WatchdogStartPacing } from './watchdog-start-pacing'
import {
  readWanted,
  takeWatchdogRequest,
  writeWanted,
  type WatchdogEvent,
  type WatchdogRequest
} from './watchdog-state-files'

/** A launcher stop kills before it removes its record: look again before calling it a crash. */
const DEATH_CONFIRM_MS = 10_000
/** A server that died while an update was only preparing is started again after this. */
const CRASH_WHILE_HELD_MS = 60_000
const ASKED_STOP = 'stop asked'
const ASKED_RESTART = 'restart asked'

export type WatchdogLoopDeps = {
  host: WatchdogHost
  dataDir: string
  timing: WatchdogTiming
  log: (event: Omit<WatchdogEvent, 'at'>) => void
  now?: () => number
}

type Silence = { since: number; cpuSeconds: number | null }

export class WatchdogLoop {
  private readonly now: () => number
  private lastTickAt: number | null = null
  private seen: WatchdogServerRecord | null = null
  private answered = false
  private healthySince: number | null = null
  private silence: Silence | null = null
  private deadSince: number | null = null
  private goneSince: number | null = null
  private handledDeathOf: number | null = null
  private readonly pacing: WatchdogStartPacing
  private recovering: { cause: string; since: number } | null = null
  private readonly checkSideServices: (now: number) => Promise<void>

  constructor(private readonly deps: WatchdogLoopDeps) {
    this.now = deps.now ?? Date.now
    this.pacing = new WatchdogStartPacing(deps)
    this.checkSideServices = createSideServiceCheck({
      services: deps.host.sideServices,
      timing: deps.timing,
      log: deps.log
    })
  }

  async tick(): Promise<number> {
    const { timing } = this.deps
    const now = this.now()
    if (this.lastTickAt !== null && isTickGap(timing, now - this.lastTickAt)) {
      this.forgetEvidence()
    }
    try {
      return await this.look(now)
    } finally {
      const ended = this.now()
      // Timed from the end: on a starved PC the look itself is slow, and that is not a gap. Every
      // call in a look has a time limit, so one this long was slept through.
      if (ended - now > timing.silentForMs) {
        this.forgetEvidence()
      }
      this.lastTickAt = ended
    }
  }

  private forgetEvidence(): void {
    this.silence = null
    this.deadSince = null
    this.goneSince = null
  }

  private async look(now: number): Promise<number> {
    const { host, dataDir, timing } = this.deps
    const held = host.updateHeld()
    const record = host.readRecord()
    const alive = record ? await host.isAlive(record) : false
    const wanted = readWanted(dataDir)

    const request = takeWatchdogRequest(dataDir, now)
    if (request) {
      return this.take(request, alive ? record : null, now, held)
    }
    if (wanted?.wanted === 'stopped') {
      // A server that started after the stop was asked for was started on purpose.
      if (!record || !alive || record.startedAtMs <= wanted.at) {
        this.forget()
        // An asked stop the launcher could not do (it was busy, say) is done on a later look.
        if (record && alive && wanted.reason === ASKED_STOP && !held) {
          await this.stop(record, ASKED_STOP)
        }
        return timing.tickMs
      }
      writeWanted(dataDir, { wanted: 'running', reason: 'started again', at: now })
    }
    // A restart the launcher could not do is tried again, as long as the asked server still runs.
    const restartOwed =
      wanted?.reason === ASKED_RESTART && now - wanted.at < timing.startAllowanceMs
    if (restartOwed && record && alive && !held && record.startedAtMs <= wanted.at) {
      return this.restart(record, now)
    }
    if (!record) {
      return this.noRecord(now, held)
    }
    this.goneSince = null
    if (!alive) {
      return this.dead(record, now, held)
    }
    this.deadSince = null
    return this.running(record, now, held)
  }

  /** Asked for from anywhere, done here: what is started starts outside the asker's own job. */
  private async take(
    request: WatchdogRequest,
    running: WatchdogServerRecord | null,
    now: number,
    held: boolean
  ): Promise<number> {
    const { host, dataDir, log } = this.deps
    log({ event: 'asked', cause: request.kind })
    if (request.kind === 'update') {
      if (request.update) {
        const result = await host.runUpdate(request.update, held)
        log({ event: 'asked', cause: 'update asked', detail: result.detail })
      }
    } else if (request.kind === 'stop') {
      writeWanted(dataDir, { wanted: 'stopped', reason: ASKED_STOP, at: now })
      if (running) {
        await this.stop(running, ASKED_STOP)
      }
      this.forget()
    } else {
      writeWanted(dataDir, { wanted: 'running', reason: `${request.kind} asked`, at: now })
      this.pacing.startFrom()
      if (!running) {
        // A record the launcher removed just before this ask must not undo it.
        this.seen = null
        this.goneSince = null
      }
      if (request.kind === 'restart' && running && !held) {
        return this.restart(running, now)
      }
    }
    return 1_000
  }

  private async stop(record: WatchdogServerRecord, cause: string): Promise<WatchdogActionResult> {
    const stopped = await this.deps.host.stopServer(record)
    this.deps.log({ event: 'stopped', cause, pid: record.pid, detail: stopped.detail })
    return stopped
  }

  private async restart(record: WatchdogServerRecord, now: number): Promise<number> {
    const stopped = await this.stop(record, ASKED_RESTART)
    if (!stopped.ok) {
      return this.deps.timing.tickMs
    }
    this.seen = null
    this.silence = null
    this.pacing.startFrom()
    this.recovering = { cause: ASKED_RESTART, since: now }
    await endLeftovers(this.deps.host, this.deps.log)
    return 1_000
  }

  private forget(): void {
    this.seen = null
    this.silence = null
    this.deadSince = null
    this.goneSince = null
    this.recovering = null
    this.pacing.reset()
  }

  private async noRecord(now: number, held: boolean): Promise<number> {
    const { dataDir, timing, log } = this.deps
    this.silence = null
    this.deadSince = null
    if (held) {
      // The updater stopped it; what it starts next is not this one.
      this.seen = null
      return timing.tickMs
    }
    if (this.seen) {
      this.goneSince ??= now
      if (now - this.goneSince < timing.tickMs) {
        return timing.tickMs
      }
      // Removed by the launcher's own stop, with no update running: someone meant it.
      writeWanted(dataDir, { wanted: 'stopped', reason: 'stopped with the launcher', at: now })
      log({ event: 'stopped', cause: 'stopped with the launcher', pid: this.seen.pid })
      this.forget()
      return timing.tickMs
    }
    return this.start(now, this.recovering?.cause ?? 'Orca was not running')
  }

  private async dead(record: WatchdogServerRecord, now: number, held: boolean): Promise<number> {
    const { timing } = this.deps
    this.silence = null
    this.healthySince = null
    if (this.handledDeathOf !== record.pid) {
      this.deadSince ??= now
      const confirmAfter = held ? CRASH_WHILE_HELD_MS : DEATH_CONFIRM_MS
      if (now - this.deadSince < confirmAfter) {
        return Math.min(confirmAfter, timing.tickMs)
      }
      await this.ended(record, now)
    }
    return this.start(now, this.recovering?.cause ?? 'ended unexpectedly')
  }

  private async ended(record: WatchdogServerRecord, now: number): Promise<void> {
    const { host, log } = this.deps
    const rebooted = host.bootedAtMs() > record.startedAtMs
    const exitCode = rebooted ? null : host.exitCode(record.pid)
    const cause = rebooted ? 'the PC restarted' : 'ended unexpectedly'
    this.handledDeathOf = record.pid
    this.seen = record
    this.recovering = { cause, since: now }
    if (rebooted) {
      this.pacing.startFrom(now)
    } else {
      this.pacing.failed(now)
    }
    const kept = host.keepLogs(stampOf(now))
    log({ event: 'ended', cause, pid: record.pid, exitCode, detail: kept.join(', ') })
    await endLeftovers(this.deps.host, this.deps.log)
  }

  private async running(record: WatchdogServerRecord, now: number, held: boolean): Promise<number> {
    const { host, timing, log } = this.deps
    if (this.seen?.pid !== record.pid || this.seen.startedAtMs !== record.startedAtMs) {
      this.seen = record
      this.answered = false
      this.silence = null
      this.healthySince = null
      this.handledDeathOf = null
    }
    if (await host.probe(timing.probeTimeoutMs)) {
      const at = this.now()
      this.answered = true
      this.silence = null
      this.healthySince ??= at
      if (this.recovering) {
        const seconds = Math.round((at - this.recovering.since) / 1000)
        log({
          event: 'recovered',
          cause: this.recovering.cause,
          pid: record.pid,
          detail: `${seconds}s`
        })
        this.recovering = null
      }
      if (at - this.healthySince >= timing.healthyAfterMs) {
        this.pacing.healthy()
      }
      if (!held) {
        await this.checkSideServices(at)
      }
      return timing.tickMs
    }
    this.healthySince = null
    return this.silent(record, now, held)
  }

  private async silent(record: WatchdogServerRecord, now: number, held: boolean): Promise<number> {
    const { host, timing, log } = this.deps
    const cpuSeconds = await host.cpuSeconds(record.pid)
    const before = this.silence?.cpuSeconds ?? null
    this.silence = { since: this.silence?.since ?? now, cpuSeconds }
    const verdict = judgeSilence(timing, {
      now,
      silentSince: this.silence.since,
      startedAt: record.startedAtMs,
      everAnswered: this.answered,
      cpuSecondsSinceLastLook: cpuSeconds === null || before === null ? null : cpuSeconds - before
    })
    if (verdict !== 'hung' || held) {
      return timing.tickMs
    }
    const facts = {
      ...(await host.hangFacts(record)),
      silentSeconds: Math.round((now - this.silence.since) / 1000),
      cpuSeconds
    }
    const cause = 'stopped answering'
    log({ event: 'silent', cause, pid: record.pid, facts })
    host.keepLogs(stampOf(now))
    const stopped = await host.stopServer(record)
    log({ event: 'ended', cause, pid: record.pid, detail: stopped.detail })
    this.silence = null
    this.pacing.failed(this.now())
    if (stopped.ok) {
      // Its record is gone because this watchdog removed it, not because someone asked.
      this.seen = null
      this.recovering = { cause, since: now }
      await endLeftovers(this.deps.host, this.deps.log)
    }
    return this.pacing.sleepMs(this.now())
  }

  private async start(now: number, cause: string): Promise<number> {
    const { host, timing, log } = this.deps
    if (this.pacing.mustWait(now) || (await this.pacing.shortOfMemory(now))) {
      return this.pacing.sleepMs(now)
    }
    this.recovering ??= { cause, since: now }
    this.seen = null
    const result = await host.start()
    if (result.ok) {
      log({ event: 'started', cause, detail: result.detail })
      return Math.min(timing.tickMs, DEATH_CONFIRM_MS)
    }
    this.pacing.failed(this.now())
    host.keepLogs(stampOf(this.now()))
    log({ event: 'start-failed', cause, detail: result.detail })
    if (this.pacing.failuresInARow === timing.tellOwnerAfter) {
      tellOwnerOfFailedStarts(host, log, this.pacing.failuresInARow)
    }
    return this.pacing.sleepMs(this.now())
  }
}
