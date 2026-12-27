// The wrong-password counters are per door, and there are at most 8 doors in all ('local' and 'other' among them), so the guesses
// one account name can get through in a window are at most 8 x 5 = 40, whatever order the doors are first used in.
import { describe, expect, it } from 'vitest'
import { LOCAL_DOOR, SignInLimiter } from './local-entry-limiter'

const NOW = 1_000_000
const guessesAt = (limiter: SignInLimiter, door: string, account = 'amy'): number => {
  let reached = 0
  for (let i = 0; i < 20; i += 1) {
    const verdict = limiter.begin(account, false, door)
    if (verdict.allowed) {
      reached += 1
      verdict.attempt.fail()
    }
  }
  return reached
}

describe('door cap', () => {
  it('worst order for the old rule (local, seven names, then "other") gives 40, not 45', () => {
    const limiter = new SignInLimiter(undefined, () => NOW)
    let total = guessesAt(limiter, LOCAL_DOOR)
    for (let i = 0; i < 7; i += 1) {
      total += guessesAt(limiter, `name:n${i}`)
    }
    total += guessesAt(limiter, 'other')
    for (let i = 7; i < 12; i += 1) {
      total += guessesAt(limiter, `name:n${i}`)
    }
    expect(total).toBe(40)
  })

  it('names first, then local, then other: still 40', () => {
    const limiter = new SignInLimiter(undefined, () => NOW)
    let total = 0
    for (let i = 0; i < 12; i += 1) {
      total += guessesAt(limiter, `name:n${i}`)
    }
    total += guessesAt(limiter, LOCAL_DOOR) + guessesAt(limiter, 'other')
    expect(total).toBe(40)
  })

  it('"local" and "other" always have their own counters, however many names were used first', () => {
    const limiter = new SignInLimiter(undefined, () => NOW)
    for (let i = 0; i < 30; i += 1) {
      guessesAt(limiter, `name:n${i}`)
    }
    expect(guessesAt(limiter, LOCAL_DOOR)).toBe(5)
    expect(guessesAt(limiter, 'other', 'ben')).toBe(5)
    // the owner's name on the computer itself is not touched by a flood on the names
    const flood = new SignInLimiter(undefined, () => NOW)
    for (let i = 0; i < 30; i += 1) {
      guessesAt(flood, `name:n${i}`, 'amy')
    }
    expect(flood.begin('amy', false, LOCAL_DOOR).allowed).toBe(true)
  })

  it('a door that is not named in the list of eight shares "other"', () => {
    const limiter = new SignInLimiter(undefined, () => NOW)
    for (let i = 0; i < 6; i += 1) {
      guessesAt(limiter, `name:n${i}`)
    }
    // two further names: together they get one door's five tries, shared with "other"
    expect(guessesAt(limiter, 'name:late1')).toBe(5)
    expect(guessesAt(limiter, 'name:late2')).toBe(0)
    expect(guessesAt(limiter, 'other')).toBe(0)
  })

  it('the window ends: five more tries per door', () => {
    let t = NOW
    const limiter = new SignInLimiter(undefined, () => t)
    expect(guessesAt(limiter, LOCAL_DOOR)).toBe(5)
    expect(guessesAt(limiter, LOCAL_DOOR)).toBe(0)
    t += 16 * 60_000
    expect(guessesAt(limiter, LOCAL_DOOR)).toBe(5)
  })
})
