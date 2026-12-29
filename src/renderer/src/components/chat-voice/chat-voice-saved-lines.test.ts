import { describe, expect, it } from 'vitest'
import { hostKeepsCallLines, mergeSavedLines } from './chat-voice-saved-lines'

describe('the lines of a call, server and browser', () => {
  it('lets the server win on the same entry and keeps what only the browser has, in time order', () => {
    const merged = mergeSavedLines(
      [
        { who: 'you', text: 'old copy', at: 10 },
        { who: 'voice', text: 'only here', at: 5 }
      ],
      [
        { who: 'you', text: 'newer version', at: 10, messageId: 'orca:m1' },
        { who: 'voice', text: 'saved', at: 11 }
      ]
    )
    expect(merged.map((turn) => turn.text)).toEqual(['only here', 'newer version', 'saved'])
    expect(merged[1].messageId).toBe('orca:m1')
  })

  it('shows the browser copy as it is when the server has nothing, and keeps the last 200', () => {
    const kept = Array.from({ length: 250 }, (_, i) => ({
      who: 'you' as const,
      text: `n${i}`,
      at: i
    }))
    expect(mergeSavedLines(kept.slice(0, 3), [])).toEqual(kept.slice(0, 3))
    expect(mergeSavedLines(kept, [{ who: 'voice', text: 'x', at: 1000 }])).toHaveLength(200)
  })

  it('asks the host for the capability before it reads', () => {
    expect(hostKeepsCallLines(['chat-voice-lines.v1', 'other'])).toBe(true)
    expect(hostKeepsCallLines(['other'])).toBe(false)
    expect(hostKeepsCallLines(undefined)).toBe(false)
  })
})
