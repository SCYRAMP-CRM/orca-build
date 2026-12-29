import { describe, expect, it } from 'vitest'
import { clearedAtOf, mergeSavedLines, savedLinesOf } from './chat-voice-saved-lines'

describe('the lines of a call, server and browser', () => {
  it('lets the server win on the same entry, keeps what only the browser has and a local messageId, in time order', () => {
    const merged = mergeSavedLines(
      [
        { who: 'you', text: 'old copy', at: 10, messageId: 'orca:local' },
        { who: 'voice', text: 'only here', at: 5 }
      ],
      [
        { who: 'you', text: 'newer version', at: 10 },
        { who: 'voice', text: 'saved', at: 11, gone: true }
      ]
    )
    expect(merged.map((turn) => turn.text)).toEqual(['only here', 'newer version', 'saved'])
    expect(merged[1].messageId).toBe('orca:local')
    expect(merged[2].gone).toBe(true)
  })

  it('hands back the kept list itself when the server has nothing, and keeps the last 200', () => {
    const kept = Array.from({ length: 250 }, (_, i) => ({
      who: 'you' as const,
      text: `n${i}`,
      at: i
    }))
    const same = kept.slice(0, 3)
    expect(mergeSavedLines(same, [])).toBe(same)
    expect(mergeSavedLines(kept, [{ who: 'voice', text: 'x', at: 1000 }])).toHaveLength(200)
  })

  it('reads an answer leniently: only real lines pass', () => {
    expect(
      savedLinesOf({
        lines: [{ who: 'you', text: 'a', at: 1 }, { who: 'x', text: 'b', at: 2 }, null, 5]
      })
    ).toEqual([{ who: 'you', text: 'a', at: 1 }])
    expect(savedLinesOf(null)).toEqual([])
    expect(savedLinesOf({ lines: 'no' })).toEqual([])
  })
})

describe('lines the owner deleted', () => {
  it('shows nothing at or before the cleared time, from either copy, and keeps later lines', () => {
    const kept = [
      { who: 'you' as const, text: 'old here', at: 5 },
      { who: 'you' as const, text: 'new here', at: 12 }
    ]
    const saved = [
      { who: 'voice' as const, text: 'old there', at: 8 },
      { who: 'voice' as const, text: 'new there', at: 13 }
    ]
    expect(mergeSavedLines(kept, saved, 10).map((turn) => turn.text)).toEqual([
      'new here',
      'new there'
    ])
    expect(mergeSavedLines(kept, saved, 0)).toHaveLength(4)
  })

  it('leaves the list as it was when nothing is cleared that is in it (same identity)', () => {
    const kept = [{ who: 'you' as const, text: 'late', at: 50 }]
    expect(mergeSavedLines(kept, [], 10)).toBe(kept)
  })

  it('reads the cleared time leniently', () => {
    expect(clearedAtOf({ lines: [], clearedAt: 42.5 })).toBe(42.5)
    expect(clearedAtOf({ clearedAt: -1 })).toBe(0)
    expect(clearedAtOf({ clearedAt: 'x' })).toBe(0)
    expect(clearedAtOf(null)).toBe(0)
  })
})
