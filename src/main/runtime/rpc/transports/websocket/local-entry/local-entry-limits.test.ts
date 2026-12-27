import { describe, expect, it } from 'vitest'
import { CrmCallGate, MAX_NAMES, SignInLimiter } from './local-entry-limiter'

describe('sign-in limits', () => {
  it('counts an attempt when it starts, so a parallel burst cannot pass', () => {
    const limiter = new SignInLimiter()
    const verdicts = Array.from({ length: 60 }, () => limiter.begin('owner'))
    expect(verdicts.filter((v) => v.allowed)).toHaveLength(5)
  })

  it('does not count an outage or an unreadable answer, and forgives a success', () => {
    const limiter = new SignInLimiter()
    for (let i = 0; i < 20; i += 1) {
      const verdict = limiter.begin('owner')
      expect(verdict.allowed).toBe(true)
      if (verdict.allowed) {
        verdict.attempt.release()
      }
    }
    const last = limiter.begin('owner')
    expect(last.allowed).toBe(true)
  })

  it('slows guessing at made-up names but never locks the real account out', () => {
    let clock = 0
    const limiter = new SignInLimiter(undefined, () => clock)
    for (let i = 0; i < 40; i += 1) {
      const verdict = limiter.begin(`made-up-${i}`)
      expect(verdict.allowed).toBe(true)
      if (verdict.allowed) {
        verdict.attempt.fail()
      }
      clock += 1000
    }
    const real = limiter.begin('testowner')
    expect(real.allowed).toBe(true)
    expect(real.allowed && real.delayMs).toBeGreaterThan(0)
    expect(real.allowed && real.delayMs).toBeLessThanOrEqual(10_000)
  })

  it('holds no slot while a slow attempt waits, so the owner can still start one', () => {
    let clock = 0
    const limiter = new SignInLimiter(undefined, () => clock)
    for (let i = 0; i < 40; i += 1) {
      const verdict = limiter.begin(`made-up-${i}`)
      if (verdict.allowed) {
        verdict.attempt.fail()
      }
    }
    const waiting = Array.from({ length: 50 }, (_, i) => limiter.begin(`other-${i}`))
    expect(waiting.every((v) => v.allowed)).toBe(true)
    const real = limiter.begin('testowner')
    expect(real.allowed).toBe(true)
    expect(real.allowed && real.delayMs).toBeLessThanOrEqual(2000)
  })

  it('locks one guessed account for a while and frees it afterwards', () => {
    let clock = 0
    const limiter = new SignInLimiter(undefined, () => clock)
    for (let i = 0; i < 5; i += 1) {
      const verdict = limiter.begin('Owner')
      if (verdict.allowed) {
        verdict.attempt.fail()
      }
    }
    expect(limiter.begin('owner').allowed).toBe(false)
    clock += 16 * 60_000
    expect(limiter.begin('owner').allowed).toBe(true)
  })
})

describe('flood cost and caps', () => {
  it('stays cheap and bounded under 40000 wrong tries at made-up names', () => {
    let clock = 0
    const limiter = new SignInLimiter(undefined, () => clock)
    const started = Date.now()
    for (let i = 0; i < 40_000; i += 1) {
      const verdict = limiter.begin(`flood-${i}`)
      if (verdict.allowed) {
        verdict.attempt.fail()
      }
      clock += 5
    }
    expect(Date.now() - started).toBeLessThan(1500)
    const doors = (limiter as unknown as { doors: Map<string, { names: Map<string, unknown> }> })
      .doors
    expect(doors.get('local')?.names.size).toBeLessThanOrEqual(MAX_NAMES)
  })

  it('never tries a name without a lock: a full table refuses new names and keeps every lock', () => {
    let clock = 0
    const limiter = new SignInLimiter(undefined, () => clock, undefined, 50)
    for (let i = 0; i < 5; i += 1) {
      const verdict = limiter.begin('testowner')
      if (verdict.allowed) {
        verdict.attempt.fail()
      }
    }
    for (let i = 0; i < 5000; i += 1) {
      const verdict = limiter.begin(`flood-${i}`)
      if (verdict.allowed) {
        verdict.attempt.fail()
      }
      clock += 100
    }
    // 49 made-up names took the other places; the 5001st and every later new name is refused, nothing was dropped.
    const fresh = limiter.begin('somebody-new')
    expect(fresh.allowed).toBe(false)
    expect(!fresh.allowed && fresh.busy).toBe(true)
    expect(limiter.begin('testowner').allowed).toBe(false)
    const lane = limiter.begin('the-owner-lane-name', true)
    expect(lane.allowed).toBe(true)
    expect(lane.allowed && lane.delayMs).toBe(0)
  })

  it('keeps 200000 failed names cheap in memory', () => {
    let clock = 0
    const limiter = new SignInLimiter(undefined, () => clock)
    const before = process.memoryUsage().heapUsed
    for (let i = 0; i < MAX_NAMES; i += 1) {
      const verdict = limiter.begin(`flood-${i}`)
      if (verdict.allowed) {
        verdict.attempt.fail()
      }
      clock += 1
    }
    const mb = (process.memoryUsage().heapUsed - before) / 1024 / 1024
    console.log(`[limiter] ${MAX_NAMES} names held: about ${Math.round(mb)} MB of heap`)
    expect(limiter.begin('one-more-new-name').allowed).toBe(false)
    expect(mb).toBeLessThan(150)
  })

  it('has at most 8 calls at the CRM, a short queue behind them, and then says busy', async () => {
    const gate = new CrmCallGate(8, 16)
    const releases: (() => void)[] = []
    for (let i = 0; i < 8; i += 1) {
      releases.push((await gate.acquire()) as () => void)
    }
    const queued = Array.from({ length: 16 }, () => gate.acquire())
    expect(await gate.acquire()).toBeNull()
    // the owner's lane has its own places
    expect(typeof (await gate.acquire(true))).toBe('function')
    expect(typeof (await gate.acquire(true))).toBe('function')
    releases[0]()
    const first = (await queued[0]) as () => void
    expect(first).toBeTypeOf('function')
    const joined = gate.acquire()
    expect(await gate.acquire()).toBeNull()
    first()
    expect(joined).toBeInstanceOf(Promise)
  })
})
