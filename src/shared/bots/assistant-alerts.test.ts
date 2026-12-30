import { describe, expect, it } from 'vitest'
import { type AssistantAlertKind, foldAlerts, newAlerts } from './assistant-alerts'
import type { AssistantLiveRow } from './bot-assistant-live'

const row = (over: Partial<AssistantLiveRow>): AssistantLiveRow => ({
  id: 'item:u1',
  title: 'Write the page',
  state: 'working',
  who: null,
  bot: null,
  chat: null,
  step: null,
  stepAt: null,
  startedAt: null,
  item: 1,
  itemUid: 'u1',
  itemBotId: 'b',
  dispatchId: 'd1',
  pr: null,
  ask: null,
  canUndo: false,
  hold: null,
  ...over
})
const none = new Set<string>()

describe('new alerts', () => {
  it('each state gives one alert; a working row gives none', () => {
    const rows = [
      row({ itemUid: 'a', state: 'needs_you' }),
      row({ itemUid: 'b', state: 'ready' }),
      row({ itemUid: 'c', state: 'stopped' }),
      row({ itemUid: 'd', state: 'stuck' }),
      row({ itemUid: 'e', state: 'working' }),
      row({ itemUid: 'f', state: 'queued' })
    ]
    const kinds = newAlerts({ rows, told: none }).map((alert) => alert.kind)
    expect(kinds).toEqual(['needs_you', 'done', 'stopped', 'stuck'])
  })
  it('each key once, ever: what was told is not told again', () => {
    const rows = [row({ state: 'stuck' })]
    const first = newAlerts({ rows, told: none })
    expect(first).toHaveLength(1)
    expect(newAlerts({ rows, told: new Set(first.map((a) => a.key)) })).toEqual([])
  })
  it('a restart does not repeat: the keys are all that is kept', () => {
    const told = new Set(['u1:stuck'])
    expect(newAlerts({ rows: [row({ state: 'stuck' })], told })).toEqual([])
  })
  it('switching on is silent: everything present is marked told first', () => {
    const rows = [row({ itemUid: 'a', state: 'ready' }), row({ itemUid: 'b', state: 'stuck' })]
    const present = newAlerts({ rows, told: none })
    const told = new Set(present.map((a) => a.key))
    expect(newAlerts({ rows, told })).toEqual([])
    expect(
      newAlerts({ rows: [...rows, row({ itemUid: 'c', state: 'ready' })], told })
    ).toHaveLength(1)
  })
  it('a new question of the same worker is new; the same question is not', () => {
    const hold = (number: number, approvalId: string) =>
      row({
        id: `hold:${approvalId}`,
        state: 'needs_you',
        itemUid: null,
        hold: { number, say: 'Push main', command: null, dispatchId: 'd1', approvalId }
      })
    const first = newAlerts({ rows: [hold(1, 'ap1')], told: none })
    expect(newAlerts({ rows: [hold(1, 'ap1')], told: new Set(first.map((a) => a.key)) })).toEqual(
      []
    )
    expect(
      newAlerts({ rows: [hold(2, 'ap2')], told: new Set(first.map((a) => a.key)) })
    ).toHaveLength(1)
  })
  it('finished items count as done, and only the kinds asked for are told', () => {
    const kinds = new Set<AssistantAlertKind>(['done'])
    const alerts = newAlerts({
      rows: [row({ itemUid: 'a', state: 'needs_you' })],
      finished: [{ uid: 'z', number: 9, title: 'Old job' }],
      told: none,
      kinds
    })
    expect(alerts.map((a) => a.key)).toEqual(['z:done'])
  })
})

describe('folding alerts into one notice', () => {
  it('one alert is its own line; none is nothing', () => {
    expect(foldAlerts([])).toBeNull()
    expect(foldAlerts([{ key: 'k', kind: 'done', line: 'Write the page is done' }])?.body).toBe(
      'Write the page is done'
    )
  })
  it('three at once become one line', () => {
    const alerts = ['a', 'b', 'c'].map((key) => ({ key, kind: 'done' as const, line: key }))
    expect(foldAlerts(alerts)).toMatchObject({
      body: '3 pieces of work are done',
      keys: ['a', 'b', 'c']
    })
  })
  it('a mix says how many need a look', () => {
    const notice = foldAlerts([
      { key: 'a', kind: 'done', line: 'a' },
      { key: 'b', kind: 'stuck', line: 'b' }
    ])
    expect(notice?.body).toBe('2 pieces of work need a look')
  })
})
