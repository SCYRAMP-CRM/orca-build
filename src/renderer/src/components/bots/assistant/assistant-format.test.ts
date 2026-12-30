import { describe, expect, it } from 'vitest'
import type { AssistantLiveRow } from '../../../../../shared/bots/bot-assistant-live'
import { assistantRowTarget, assistantStripText, groupRowsByInstance } from './assistant-format'

const row = (
  state: AssistantLiveRow['state'],
  more: Partial<AssistantLiveRow> = {}
): AssistantLiveRow => ({
  id: `item:${state}`,
  title: 'Login button',
  state,
  who: null,
  bot: null,
  chat: null,
  step: null,
  stepAt: null,
  startedAt: null,
  item: 12,
  itemUid: 'u',
  itemBotId: 'b',
  dispatchId: null,
  pr: null,
  ask: null,
  canUndo: false,
  hold: null,
  ...more
})

describe('rows grouped by instance', () => {
  it('puts an instance’s work together under its name, in order of first appearance', () => {
    const groups = groupRowsByInstance([
      row('working', { id: 'a', instance: 'Home 4 (Emails)' }),
      row('working', { id: 'b' }),
      row('working', { id: 'c', instance: 'Home 4 (Emails)' })
    ])
    expect(groups.map((g) => [g.instance, g.rows.map((r) => r.id)])).toEqual([
      ['Home 4 (Emails)', ['a', 'c']],
      [null, ['b']]
    ])
  })
})

describe('the Assistant list in words', () => {
  it('counts what runs apart from what is stuck, so a stuck row is never "running"', () => {
    expect(
      assistantStripText([
        row('working'),
        row('working'),
        row('stuck'),
        row('needs_you'),
        row('queued')
      ])
    ).toBe('2 running · 1 stuck · 1 needs you · 1 queued')
    expect(assistantStripText([row('stuck'), row('stuck')])).toBe('2 stuck')
    expect(assistantStripText([])).toBe('Nothing running')
  })

  it("sends a tapped row's next message to that work", () => {
    expect(assistantRowTarget(row('working'))).toBe('[to #12 Login button] ')
    expect(assistantRowTarget(row('working', { item: null, dispatchId: 'abc' }))).toBe(
      '[to dispatch:abc Login button] '
    )
    expect(assistantRowTarget(row('working', { title: 'a [b]\nc' }))).not.toMatch(/[\n]|\[b\]/)
  })
})
