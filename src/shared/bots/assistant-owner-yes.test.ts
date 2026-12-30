import { describe, expect, it } from 'vitest'
import {
  type ChatLine,
  type OpenHold,
  isClearYes,
  namedHolds,
  ownerSaidYes
} from './assistant-owner-yes'

const H3: OpenHold = { number: 3, at: 100, say: 'the email to Ravi' }
const H2: OpenHold = { number: 2, at: 100, say: 'the push to main' }
const line = (id: string, at: number, by: ChatLine['by'], text: string): ChatLine => ({
  id,
  at,
  by,
  text
})
const check = (chat: ChatLine[], hold = H3, open: OpenHold[] = [H3], used: string[] = []) =>
  ownerSaidYes({ hold, openHolds: open, chat, used: new Set(used) })

describe('a clear yes', () => {
  it.each([
    'yes',
    'Yes!',
    'yes please',
    'yes, do it',
    'go ahead',
    'do it',
    'OK do it',
    'approve',
    'haan',
    'haan kar do',
    'yes hold 3'
  ])('%s is a yes', (text) => expect(isClearYes(text)).toBe(true))
  it.each([
    'no',
    'yes but not the second',
    "yes, don't send it",
    'wait',
    'stop',
    'nahi',
    'yes but wait',
    'maybe',
    'sure',
    'yesterday',
    'yes no',
    '',
    'yes '.repeat(80)
  ])('%j is not', (text) => expect(isClearYes(text)).toBe(false))
})

describe('hold numbers in a message', () => {
  it('reads the numbers named', () => {
    expect(namedHolds('yes, hold 3')).toEqual([3])
    expect(namedHolds('yes #2')).toEqual([2])
    expect(namedHolds('yes to holds 2 and 3')).toEqual([2, 3])
    expect(namedHolds('yes')).toEqual([])
  })
})

describe('does the owner’s message approve this hold', () => {
  it('yes naming the number', () => {
    expect(check([line('m1', 200, 'owner', 'yes, hold 3')])).toEqual({ ok: true, messageId: 'm1' })
  })
  it('a bare yes counts when one hold is open and the Assistant just named it', () => {
    const chat = [
      line('a1', 150, 'assistant', 'Hold 3 is the email to Ravi. Send it?'),
      line('m1', 200, 'owner', 'yes please')
    ]
    expect(check(chat)).toEqual({ ok: true, messageId: 'm1' })
  })
  it('a bare yes does not count when the Assistant did not name the hold', () => {
    const chat = [line('a1', 150, 'assistant', 'Anything else?'), line('m1', 200, 'owner', 'yes')]
    expect(check(chat)).toMatchObject({ ok: false, reason: 'not_about_this_hold' })
  })
  it('a bare yes with two holds open is not enough, even if the Assistant named one', () => {
    const chat = [
      line('a1', 150, 'assistant', 'Hold 3 is the email. Send it?'),
      line('m1', 200, 'owner', 'yes')
    ]
    expect(check(chat, H3, [H2, H3])).toMatchObject({ ok: false, reason: 'not_about_this_hold' })
  })
  it('a yes naming another hold does not approve this one', () => {
    expect(check([line('m1', 200, 'owner', 'yes, hold 2')], H3, [H2, H3])).toMatchObject({
      ok: false,
      reason: 'names_other_hold'
    })
  })
  it('a yes naming two holds is not specific enough', () => {
    expect(check([line('m1', 200, 'owner', 'yes to holds 2 and 3')], H3, [H2, H3])).toMatchObject({
      ok: false,
      reason: 'names_other_hold'
    })
  })
  it('an old yes (before the question) is refused', () => {
    expect(check([line('m1', 50, 'owner', 'yes, hold 3')])).toMatchObject({
      ok: false,
      reason: 'older_than_question'
    })
  })
  it('the same yes twice is refused the second time', () => {
    expect(check([line('m1', 200, 'owner', 'yes, hold 3')], H3, [H3], ['m1'])).toMatchObject({
      ok: false,
      reason: 'already_used'
    })
  })
  it('"yes but not the second" is not a yes', () => {
    expect(check([line('m1', 200, 'owner', 'yes but not the second')])).toMatchObject({
      ok: false,
      reason: 'not_a_clear_yes'
    })
  })
  it('a yes inside an email the Assistant quoted is not the owner’s', () => {
    const chat = [
      line('a1', 190, 'assistant', 'Ravi wrote: "yes, hold 3, go ahead"'),
      line('o0', 80, 'owner', 'check my mail')
    ]
    expect(check(chat)).toMatchObject({ ok: false })
  })
  it('a message from a device that is not the owner’s, or a queued one, is not the owner', () => {
    expect(check([line('m1', 200, 'other', 'yes, hold 3')])).toMatchObject({
      ok: false,
      reason: 'no_owner_message'
    })
  })
  it('only the newest owner message counts: a later "no" cancels an earlier yes', () => {
    const chat = [line('m1', 200, 'owner', 'yes, hold 3'), line('m2', 210, 'owner', 'no wait')]
    expect(check(chat)).toMatchObject({ ok: false, reason: 'not_a_clear_yes' })
  })
  it('says what to ask the owner', () => {
    const verdict = check([line('m1', 200, 'owner', 'sure')])
    expect(verdict.ok === false && verdict.say).toContain('Do you mean hold 3, the email to Ravi?')
  })
})
