// The guest sign-in's slow-down: wrong tries are counted per account and source together, a higher number per account alone, and
// tries per source and overall. One person's wrong tries must not lock out another person (nor the same person from another place).
import { describe, expect, it } from 'vitest'
import { createGuestSessions } from './guest-sessions'

const tryWrong = (
  guests: ReturnType<typeof createGuestSessions>,
  name: string,
  source: string,
  times: number
): number => {
  let allowed = 0
  for (let i = 0; i < times; i++) {
    if (guests.mayTry(name, source)) {
      allowed += 1
      guests.failed(name, source)
    }
  }
  return allowed
}

describe('the guest sign-in slow-down', () => {
  it('stops one source guessing one account after five wrong tries, for ten minutes', () => {
    let clock = 1_000_000
    const guests = createGuestSessions(() => clock)
    expect(tryWrong(guests, 'ann', '100.64.0.7', 8)).toBe(5)
    expect(guests.mayTry('ann', '100.64.0.7')).toBe(false)
    clock += 9 * 60_000
    expect(guests.mayTry('ann', '100.64.0.7')).toBe(false)
    clock += 2 * 60_000
    expect(guests.mayTry('ann', '100.64.0.7')).toBe(true)
  })

  it('does not let wrong tries from one place lock the same person out from another place, or another person out', () => {
    const guests = createGuestSessions(() => 1_000_000)
    expect(tryWrong(guests, 'ann', '100.64.0.7', 5)).toBe(5)
    expect(guests.mayTry('ann', '100.64.0.7')).toBe(false)
    expect(guests.mayTry('ann', '100.64.0.8')).toBe(true)
    expect(guests.mayTry('Ann', '100.64.0.9')).toBe(true)
    expect(guests.mayTry('bob', '100.64.0.7')).toBe(true)
  })

  it('still stops guessing at one account from many places, with a higher number for the account alone', () => {
    const guests = createGuestSessions(() => 1_000_000)
    let allowed = 0
    for (let source = 1; source <= 10; source++) {
      allowed += tryWrong(guests, 'ann', `100.64.1.${source}`, 5)
    }
    expect(allowed).toBe(15)
    expect(guests.mayTry('ann', '100.64.1.200')).toBe(false)
    expect(guests.mayTry('bob', '100.64.1.200')).toBe(true)
  })

  it('stops one place trying many names fast, but not the others', () => {
    let clock = 1_000_000
    const guests = createGuestSessions(() => clock)
    let allowed = 0
    for (let i = 0; i < 40; i++) {
      allowed += guests.mayTry(`name-${i}`, '100.64.0.7') ? 1 : 0
    }
    expect(allowed).toBe(20)
    expect(guests.mayTry('ann', '100.64.0.8')).toBe(true)
    clock += 61_000
    expect(guests.mayTry('ann', '100.64.0.7')).toBe(true)
  })

  it('has a limit for everybody together that one place cannot reach alone', () => {
    const guests = createGuestSessions(() => 1_000_000)
    let allowed = 0
    for (let source = 1; source <= 40; source++) {
      for (let i = 0; i < 20; i++) {
        allowed += guests.mayTry(`name-${source}-${i}`, `100.64.2.${source}`) ? 1 : 0
      }
    }
    expect(allowed).toBe(60)
  })

  it('forgets the wrong tries of a place after a good sign-in', () => {
    const guests = createGuestSessions(() => 1_000_000)
    tryWrong(guests, 'ann', '100.64.0.7', 4)
    guests.succeeded('ann', '100.64.0.7')
    expect(tryWrong(guests, 'ann', '100.64.0.7', 6)).toBe(5)
  })
})
