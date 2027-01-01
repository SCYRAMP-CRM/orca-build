import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { WatchdogHost, WatchdogServerRecord } from './watchdog-host'
import { WatchdogLoop } from './watchdog-loop'
import { WATCHDOG_TIMING } from './watchdog-policy'
import {
  readWanted,
  writeWanted,
  writeWatchdogRequest,
  type WatchdogEvent
} from './watchdog-state-files'

type Lists = {
  record: WatchdogServerRecord | null
  freeCommit: number | null
  leftovers: string[]
  updates: unknown[]
  refused: unknown[]
  told: string[]
  events: Omit<WatchdogEvent, 'at'>[]
}

/** A made-up machine with one server and a clock the test moves. */
function createMachine() {
  const starting: Lists = {
    record: null,
    freeCommit: 20_000,
    leftovers: [],
    updates: [],
    refused: [],
    told: [],
    events: []
  }
  const machine = {
    ...starting,
    now: 1_000_000,
    bootedAt: 0,
    alive: false,
    answers: true,
    cpu: 0,
    cpuPerLook: 0,
    lookTakes: 0,
    held: false,
    startWorks: true,
    stopWorks: true,
    sideUp: true,
    starts: 0,
    stops: 0,
    sideStarts: 0,
    nextPid: 100,
    run(): void {
      machine.record = { pid: machine.nextPid++, startedAtMs: machine.now }
      machine.alive = true
    }
  }
  const host: WatchdogHost = {
    readRecord: () => machine.record,
    isAlive: async () => machine.alive,
    probe: async () => {
      machine.now += machine.lookTakes
      return machine.answers
    },
    cpuSeconds: async () => (machine.cpu += machine.cpuPerLook),
    updateHeld: () => machine.held,
    bootedAtMs: () => machine.bootedAt,
    start: async () => {
      machine.starts += 1
      if (!machine.startWorks) {
        machine.record = null
        return { ok: false, detail: 'exit 1' }
      }
      machine.run()
      return { ok: true, detail: 'started' }
    },
    runUpdate: async (update, busy) => {
      if (busy) {
        machine.refused.push(update)
        return { ok: false, detail: 'busy' }
      }
      machine.updates.push(update)
      return { ok: true, detail: 'started' }
    },
    stopServer: async () => {
      machine.stops += 1
      if (!machine.stopWorks) {
        return { ok: false, detail: 'RESULT=busy' }
      }
      machine.record = null
      machine.alive = false
      machine.answers = true
      return { ok: true, detail: 'stopped' }
    },
    sideServices: [
      {
        name: 'web filter',
        up: async () => machine.sideUp,
        start: async () => {
          machine.sideStarts += 1
          return { ok: true, detail: 'started' }
        }
      }
    ],
    freeCommitMb: async () => machine.freeCommit,
    hangFacts: async () => ({ freeCommitMb: 900, diskQueue: 7 }),
    endLeftovers: async () => machine.leftovers.splice(0),
    exitCode: () => 134,
    keepLogs: () => ['kept.err.log'],
    tellOwner: (message) => machine.told.push(message)
  }
  return { machine, host }
}

let dataDir: string

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'orca-watchdog-'))
})

afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true })
})

function createWatchdog() {
  const { machine, host } = createMachine()
  const loop = new WatchdogLoop({
    host,
    dataDir,
    timing: WATCHDOG_TIMING,
    now: () => machine.now,
    log: (event) => machine.events.push(event)
  })
  /** Ticks as the real runner does, for this long. */
  async function pass(ms: number): Promise<void> {
    const until = machine.now + ms
    while (machine.now < until) {
      const wait = await loop.tick()
      machine.now += Math.max(wait, 1_000)
    }
  }
  const events = (name: WatchdogEvent['event']) =>
    machine.events.filter((event) => event.event === name)
  return { machine, loop, pass, events }
}

describe('watchdog loop', () => {
  it('starts Orca when nothing runs, and leaves a healthy one alone', async () => {
    const { machine, pass } = createWatchdog()
    await pass(60 * 60_000)
    expect(machine.starts).toBe(1)
    expect(machine.stops).toBe(0)
  })

  it('brings a killed server back and records the recovery with its exit code', async () => {
    const { machine, pass, events } = createWatchdog()
    await pass(60_000)
    machine.leftovers = ['bun.exe (7)']
    machine.alive = false
    await pass(60_000)
    expect(machine.starts).toBe(2)
    expect(events('ended')[0]).toMatchObject({ cause: 'ended unexpectedly', exitCode: 134 })
    expect(events('leftovers')[0]?.detail).toBe('bun.exe (7)')
    expect(events('recovered').at(-1)).toMatchObject({ cause: 'ended unexpectedly' })
  })

  it('restarts Orca itself when asked, and counts no failure', async () => {
    const { machine, pass, events } = createWatchdog()
    await pass(60_000)
    const at = machine.now
    writeWatchdogRequest(dataDir, { kind: 'restart', at })
    await pass(60_000)
    expect(machine.stops).toBe(1)
    expect(machine.starts).toBe(2)
    expect(events('recovered').at(-1)).toMatchObject({ cause: 'restart asked' })
    expect(readWanted(dataDir)?.wanted).toBe('running')
  })

  it('takes an ask once: a stop stays, a start brings it back, an update is run', async () => {
    const { machine, pass } = createWatchdog()
    await pass(60_000)
    writeWatchdogRequest(dataDir, { kind: 'stop', at: machine.now })
    await pass(10 * 60_000)
    expect(machine.stops).toBe(1)
    expect(machine.starts).toBe(1)
    writeWatchdogRequest(dataDir, { kind: 'start', at: machine.now })
    await pass(60_000)
    expect(machine.starts).toBe(2)
    writeWatchdogRequest(dataDir, {
      kind: 'update',
      at: machine.now,
      update: { action: 'publish', commit: 'abc1234' }
    })
    await pass(60_000)
    expect(machine.updates).toEqual([{ action: 'publish', commit: 'abc1234' }])
  })

  it('does an asked stop later when the launcher could not', async () => {
    const { machine, pass } = createWatchdog()
    await pass(60_000)
    machine.stopWorks = false
    writeWatchdogRequest(dataDir, { kind: 'stop', at: machine.now })
    await pass(60_000)
    expect(machine.alive).toBe(true)
    machine.stopWorks = true
    await pass(5 * 60_000)
    expect(machine.alive).toBe(false)
    expect(machine.starts).toBe(1)
    expect(readWanted(dataDir)?.wanted).toBe('stopped')
  })

  it('ignores an ask its asker has long given up', async () => {
    const { machine, pass } = createWatchdog()
    await pass(60_000)
    writeWatchdogRequest(dataDir, { kind: 'stop', at: machine.now - 10 * 60_000 })
    await pass(60_000)
    expect(machine.stops).toBe(0)
  })

  it('ends a silent server only after several minutes, and logs the machine first', async () => {
    const { machine, pass, events } = createWatchdog()
    await pass(60_000)
    machine.answers = false
    await pass(4 * 60_000)
    expect(machine.stops).toBe(0)
    await pass(2 * 60_000)
    expect(machine.stops).toBe(1)
    expect(events('silent')[0]?.facts).toMatchObject({ freeCommitMb: 900, diskQueue: 7 })
    await pass(60_000)
    expect(machine.starts).toBe(2)
    expect(readWanted(dataDir)?.wanted).not.toBe('stopped')
  })

  it('waits longer for a silent server that is still working', async () => {
    const { machine, pass } = createWatchdog()
    await pass(60_000)
    machine.answers = false
    machine.cpuPerLook = 10
    await pass(14 * 60_000)
    expect(machine.stops).toBe(0)
    await pass(2 * 60_000)
    expect(machine.stops).toBe(1)
  })

  it('gives a slow start its allowance', async () => {
    const { machine, pass } = createWatchdog()
    machine.answers = false
    await pass(9 * 60_000)
    expect(machine.starts).toBe(1)
    expect(machine.stops).toBe(0)
  })

  it('does not count the silence across a sleep of the machine', async () => {
    const { machine, loop, pass } = createWatchdog()
    await pass(60_000)
    machine.answers = false
    await loop.tick()
    machine.now += 60 * 60_000
    await loop.tick()
    expect(machine.stops).toBe(0)
  })

  it('ends a silent server on a starved PC where each look is slow', async () => {
    const { machine, pass } = createWatchdog()
    await pass(60_000)
    machine.answers = false
    machine.lookTakes = 90_000
    await pass(12 * 60_000)
    expect(machine.stops).toBeGreaterThanOrEqual(1)
  })

  it('does not count a sleep that fell within a look', async () => {
    const { machine, loop, pass } = createWatchdog()
    await pass(60_000)
    machine.answers = false
    machine.lookTakes = 60 * 60_000
    await loop.tick()
    machine.lookTakes = 0
    machine.now += 20_000
    await loop.tick()
    expect(machine.stops).toBe(0)
  })

  it("keeps a start asked just after the launcher's stop", async () => {
    const { machine, pass } = createWatchdog()
    await pass(60_000)
    machine.record = null
    machine.alive = false
    writeWatchdogRequest(dataDir, { kind: 'start', at: machine.now })
    await pass(2 * 60_000)
    expect(machine.starts).toBe(2)
    expect(machine.alive).toBe(true)
    expect(readWanted(dataDir)?.wanted).toBe('running')
  })

  it('does an asked restart later when the launcher could not, once', async () => {
    const { machine, pass } = createWatchdog()
    await pass(60_000)
    machine.stopWorks = false
    writeWatchdogRequest(dataDir, { kind: 'restart', at: machine.now })
    await pass(60_000)
    expect(machine.starts).toBe(1)
    machine.stopWorks = true
    await pass(5 * 60_000)
    expect(machine.starts).toBe(2)
    expect(machine.alive).toBe(true)
    const stops = machine.stops
    await pass(5 * 60_000)
    expect(machine.stops).toBe(stops)
  })

  it('gives up an asked restart the launcher refused for too long', async () => {
    const { machine, pass } = createWatchdog()
    await pass(60_000)
    machine.stopWorks = false
    writeWatchdogRequest(dataDir, { kind: 'restart', at: machine.now })
    await pass(11 * 60_000)
    const stops = machine.stops
    machine.stopWorks = true
    await pass(5 * 60_000)
    expect(machine.stops).toBe(stops)
    expect(machine.alive).toBe(true)
  })

  it('keeps trying with growing pauses, tells the owner once, and never gives up', async () => {
    const { machine, pass, events } = createWatchdog()
    machine.startWorks = false
    await pass(2 * 60_000)
    expect(machine.starts).toBeGreaterThanOrEqual(3)
    expect(machine.starts).toBeLessThanOrEqual(5)
    await pass(2 * 60 * 60_000)
    const later = machine.starts
    await pass(60 * 60_000)
    expect(machine.starts - later).toBeGreaterThanOrEqual(3)
    expect(machine.starts - later).toBeLessThanOrEqual(5)
    expect(machine.told).toHaveLength(1)
    expect(events('start-failed').length).toBe(machine.starts)
  })

  it('does not start into a memory shortage', async () => {
    const { machine, pass, events } = createWatchdog()
    machine.freeCommit = 500
    await pass(10 * 60_000)
    expect(machine.starts).toBe(0)
    expect(events('waiting')[0]).toMatchObject({ cause: 'not enough free memory' })
    machine.freeCommit = 20_000
    await pass(20 * 60_000)
    expect(machine.starts).toBe(1)
  })

  it('starts after a few looks when free memory cannot be read', async () => {
    const { machine, pass } = createWatchdog()
    machine.freeCommit = null
    await pass(5 * 60_000)
    expect(machine.starts).toBe(1)
  })

  it('keeps still while an update holds its lock, then watches the new server', async () => {
    const { machine, pass, events } = createWatchdog()
    await pass(60_000)
    machine.held = true
    machine.record = null
    machine.alive = false
    await pass(10 * 60_000)
    expect(machine.starts).toBe(1)
    machine.run()
    machine.held = false
    await pass(60_000)
    expect(machine.starts).toBe(1)
    expect(events('ended')).toHaveLength(0)
    expect(readWanted(dataDir)).toBeNull()
  })

  it('tells the updater host when another update is already running', async () => {
    const { machine, pass } = createWatchdog()
    await pass(60_000)
    machine.held = true
    writeWatchdogRequest(dataDir, {
      kind: 'update',
      at: machine.now,
      update: { action: 'publish', session: 'chat-1' }
    })
    await pass(60_000)
    expect(machine.updates).toEqual([])
    expect(machine.refused).toEqual([{ action: 'publish', session: 'chat-1' }])
  })

  it('starts the server again when it died while an update only prepared', async () => {
    const { machine, pass } = createWatchdog()
    await pass(60_000)
    machine.held = true
    machine.alive = false
    await pass(3 * 60_000)
    expect(machine.starts).toBe(2)
  })

  it("stays stopped after the launcher's stop, also for a new watchdog", async () => {
    const first = createWatchdog()
    await first.pass(60_000)
    first.machine.record = null
    first.machine.alive = false
    await first.pass(10 * 60_000)
    expect(first.machine.starts).toBe(1)
    expect(readWanted(dataDir)?.wanted).toBe('stopped')

    const afterRestart = createWatchdog()
    await afterRestart.pass(10 * 60_000)
    expect(afterRestart.machine.starts).toBe(0)
  })

  it('does not take a kill-then-remove stop for a crash', async () => {
    const { machine, loop, pass, events } = createWatchdog()
    await pass(60_000)
    machine.alive = false
    await loop.tick()
    machine.now += 10_000
    machine.record = null
    await pass(2 * 60_000)
    expect(machine.starts).toBe(1)
    expect(events('ended')).toHaveLength(0)
    expect(readWanted(dataDir)?.wanted).toBe('stopped')
  })

  it('watches again once the owner starts Orca after a stop', async () => {
    const { machine, pass } = createWatchdog()
    writeWanted(dataDir, { wanted: 'stopped', reason: 'owner', at: machine.now })
    await pass(60_000)
    expect(machine.starts).toBe(0)
    machine.run()
    await pass(60_000)
    expect(readWanted(dataDir)?.wanted).toBe('running')
    machine.alive = false
    await pass(60_000)
    expect(machine.starts).toBe(1)
  })

  it('starts at once after a PC restart and names it', async () => {
    const { machine, pass, events } = createWatchdog()
    machine.record = { pid: 5, startedAtMs: machine.now - 60_000 }
    machine.bootedAt = machine.now - 30_000
    await pass(60_000)
    expect(machine.starts).toBe(1)
    expect(events('ended')[0]).toMatchObject({ cause: 'the PC restarted', exitCode: null })
  })

  it('restarts a side service that stopped listening, with pauses', async () => {
    const { machine, pass } = createWatchdog()
    await pass(60_000)
    machine.sideUp = false
    await pass(60_000)
    expect(machine.sideStarts).toBeGreaterThanOrEqual(1)
    expect(machine.sideStarts).toBeLessThanOrEqual(4)
    expect(machine.starts).toBe(1)
  })
})
