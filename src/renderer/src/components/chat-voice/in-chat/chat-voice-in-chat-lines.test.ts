import { beforeEach, describe, expect, it } from 'vitest'
import type { ChatVoiceTurn } from '../chat-voice-memory'
import { forgetHeldLines, reconcileKeptTurns, REPORTED_LINES } from './chat-voice-reconcile'
import { useShowCallStore } from './chat-voice-in-chat-store'
import { turnsOfSession, voiceRowsOf, type ChatEvent } from './chat-voice-in-chat-lines'

const turn = (
  who: ChatVoiceTurn['who'],
  at: number,
  text: string,
  more: Partial<ChatVoiceTurn> = {}
): ChatVoiceTurn => ({
  who,
  at,
  text,
  ...more
})

describe('voiceRowsOf', () => {
  it('puts the lines in time order, in milliseconds, whatever order they were kept in', () => {
    const { rows } = voiceRowsOf(
      [turn('voice', 30, 'Done.'), turn('you', 10, 'Hello'), turn('voice', 20, 'Hi')],
      new Map()
    )
    expect(rows.map((row) => [row.kind, row.at])).toEqual([
      ['you', 10_000],
      ['voice', 20_000],
      ['voice', 30_000]
    ])
  })

  it('shows a spoken request once: the chat message is kept and marked, the spoken and sent lines go', () => {
    const { rows, joined } = voiceRowsOf(
      [
        turn('you', 10, 'um can you check the tests please'),
        turn('sent', 13, 'Check the tests.', { messageId: 'm1' }),
        turn('voice', 14, 'Passing it on.')
      ],
      new Map([['m1', 'Check the tests.']])
    )
    expect(rows).toEqual([])
    expect(joined.get('m1')).toEqual({ said: 'um can you check the tests please', at: 13_000 })
  })

  it('offers no "You said" when the words are the same, apart from case and marks', () => {
    const { joined } = voiceRowsOf(
      [turn('you', 10, 'Check the tests'), turn('sent', 13, 'x', { messageId: 'm1' })],
      new Map([['m1', 'check the tests!']])
    )
    expect(joined.get('m1')?.said).toBeNull()
  })

  it('matches by the id, never by the words', () => {
    // The chat holds a message with the very same words under another id: it is not the one the request became.
    const { rows, joined } = voiceRowsOf(
      [
        turn('you', 10, 'Check the tests.'),
        turn('sent', 13, 'Check the tests.', { messageId: 'm9' })
      ],
      new Map([['typed', 'Check the tests.']])
    )
    expect(joined.size).toBe(0)
    expect(rows.map((row) => row.kind)).toEqual(['you'])
  })

  it('without an id the spoken line stays and the sent line is left out', () => {
    const { rows, joined } = voiceRowsOf(
      [turn('you', 10, 'Check the tests.'), turn('sent', 13, 'Check the tests.')],
      new Map([['m1', 'Check the tests.']])
    )
    expect(joined.size).toBe(0)
    expect(rows.map((row) => row.kind)).toEqual(['you'])
  })

  it('keeps what the voice answered on its own, before the request', () => {
    const { rows, joined } = voiceRowsOf(
      [
        turn('you', 5, 'How is it going?'),
        turn('voice', 6, 'Still editing.'),
        turn('you', 10, 'Now check the tests'),
        turn('sent', 13, 'Check the tests.', { messageId: 'm1' })
      ],
      new Map([['m1', 'Check the tests.']])
    )
    expect(rows.map((row) => row.kind)).toEqual(['you', 'voice'])
    expect(joined.get('m1')?.said).toBe('Now check the tests')
  })

  it('leaves out lines the service replaced with a joined one', () => {
    const { rows } = voiceRowsOf(
      [turn('you', 10, 'Check the', { gone: true }), turn('you', 12, 'Check the tests please')],
      new Map()
    )
    expect(rows.map((row) => (row.kind === 'you' ? row.text : ''))).toEqual([
      'Check the tests please'
    ])
  })

  it('draws the end of a call as one quiet line', () => {
    const { rows } = voiceRowsOf([turn('note', 99, 'Call ended', { ended: 252 })], new Map())
    expect(rows).toEqual([{ kind: 'ended', key: 'voice-line:99:note', at: 99_000, seconds: 252 }])
  })
})

describe('the voice telling a long answer', () => {
  // A spoken request that became the chat's message "m1" at 10 s, answered at 60 s.
  const events = [
    { at: 10_000, kind: 'user' as const, id: 'm1' },
    { at: 60_000, kind: 'answer' as const }
  ]
  const request = [turn('sent', 10, 'Check.', { messageId: 'm1' })]
  const summaryOf = (turns: ChatVoiceTurn[], evts: ChatEvent[] = events) =>
    voiceRowsOf([...request, ...turns], new Map([['m1', 'Check.']]), evts).rows.map((row) =>
      row.kind === 'voice' ? row.summary : null
    )

  it('is drawn as the summary of that answer when it comes right after it', () => {
    expect(summaryOf([turn('voice', 75, 'It found the slow query.')])).toEqual([true])
  })

  it('is plain speech when the owner spoke in between, long after, or before any answer', () => {
    expect(
      summaryOf([turn('you', 70, 'And the invoices?'), turn('voice', 75, 'Checking.')])
    ).toEqual([null, false])
    expect(summaryOf([turn('voice', 30, 'Listening.')])).toEqual([false])
    expect(summaryOf([turn('voice', 60 + 181, 'By the way.')])).toEqual([false])
  })

  it('is plain speech after an answer to something typed, such as the greeting the call opens with', () => {
    const typed = [{ at: 10_000, kind: 'user' as const, id: 'typed' }, events[1]!]
    expect(summaryOf([turn('voice', 75, "I'm listening.")], typed)).toEqual([false])
  })

  it('is plain speech when a message of the owner came after the answer', () => {
    expect(
      summaryOf(
        [turn('voice', 120, 'On it.')],
        [...events, { at: 90_000, kind: 'user' as const, id: 'm2' }]
      )
    ).toEqual([false])
  })
})

describe('reconcileKeptTurns', () => {
  beforeEach(() => {
    forgetHeldLines()
    useShowCallStore.setState({ mode: 'chat' })
  })

  it('marks a line the service held and no longer holds: its first half, replaced by a joined line', () => {
    const first = turn('you', 10, 'Check the')
    const kept = [first, turn('voice', 11, 'Okay')]
    // The service held both, and then replaced the first half.
    reconcileKeptTurns('k', kept, [first, turn('voice', 11, 'Okay')], new Set())
    const next = reconcileKeptTurns(
      'k',
      kept,
      [turn('voice', 11, 'Okay'), turn('you', 12, 'Check the tests')],
      new Set()
    )
    expect(next.map((entry) => [entry.at, entry.gone === true])).toEqual([
      [10, true],
      [11, false]
    ])
  })

  it('never judges a line the service did not hold in this call, or one older than a full report reaches', () => {
    const old = turn('you', 1, 'earlier call')
    const kept = [old, turn('you', 10, 'a')]
    const reported = Array.from({ length: REPORTED_LINES }, (_, index) =>
      turn('voice', 100 + index, `v${index}`)
    )
    // 'a' was held once; the full report starts at 100, so nothing before it can be judged.
    reconcileKeptTurns('k', kept, [turn('you', 10, 'a')], new Set())
    expect(reconcileKeptTurns('k', kept, reported, new Set())).toBe(kept)
    const short = reconcileKeptTurns('k', kept, [turn('you', 50, 'x')], new Set())
    expect(short.map((entry) => entry.gone === true)).toEqual([false, false])
  })

  it('judges nothing while the call is shown separately', () => {
    useShowCallStore.setState({ mode: 'separate' })
    const first = turn('you', 10, 'Check the')
    reconcileKeptTurns('k', [first], [first], new Set())
    const next = reconcileKeptTurns('k', [first], [turn('you', 12, 'Check the tests')], new Set())
    expect(next[0]?.gone).toBeUndefined()
  })

  it('passes on a message id that came after the line, and changes nothing otherwise', () => {
    const kept = [turn('sent', 13, 'Check')]
    const same = reconcileKeptTurns('k', kept, [turn('sent', 13, 'Check')], new Set())
    expect(same).toBe(kept)
    const next = reconcileKeptTurns(
      'k',
      kept,
      [turn('sent', 13, 'Check', { messageId: 'm1' })],
      new Set()
    )
    expect(next[0]?.messageId).toBe('m1')
  })

  it('does not touch the answers kept as notes or the end of a call', () => {
    const kept = [
      turn('note', 20, 'Approved by voice', {}),
      turn('note', 21, 'Call ended', { ended: 5 })
    ]
    reconcileKeptTurns('k', kept, [turn('note', 20, 'x'), turn('you', 15, 'x')], new Set([20]))
    const next = reconcileKeptTurns('k', kept, [turn('you', 15, 'x')], new Set([20]))
    expect(next).toBe(kept)
  })
})

describe('turnsOfSession', () => {
  it('finds the lines of a chat by its session, on whichever computer', () => {
    const history = { 'local:s1': [turn('you', 1, 'a')], 'host-2:s2': [turn('you', 2, 'b')] }
    expect(turnsOfSession(history, 's2')[0]?.text).toBe('b')
    expect(turnsOfSession(history, 'none')).toEqual([])
  })
})
