import { describe, expect, it } from 'vitest'
import type { AgentSessionHistoryPage } from '../../../../shared/agent-session/agent-session-wire'
import type {
  AgentJournalItemBody,
  AgentJournalRenderItem
} from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { createChatRecord } from './chat-voice-record'
import { termsOf } from './chat-voice-find'

let sequence = 0
const item = (
  itemId: string,
  body: Record<string, unknown>,
  extra: Record<string, unknown> = {}
): AgentJournalRenderItem => {
  sequence += 1
  return {
    itemId,
    revision: 1,
    body: body as unknown as AgentJournalItemBody,
    sequence,
    observedAt: 1_700_000_000_000 + sequence * 1000,
    ...extra
  } as AgentJournalRenderItem
}
const say = (id: string, role: string, text: string) =>
  item(id, { kind: 'message', role, blocks: [{ type: 'text', text }] })
const tool = (id: string, input: Record<string, unknown>, head: string, truncated = false) =>
  item(id, {
    kind: 'tool-call',
    name: 'Read',
    input,
    state: 'completed',
    output: { head, byteLength: head.length, digest: 'd', truncated }
  })
const page = (items: AgentJournalRenderItem[]): AgentSessionHistoryPage =>
  ({
    sessionId: 's',
    epoch: 'e',
    direction: 'tail',
    items,
    removedItemIds: [],
    submissions: [],
    window: { oldest: null, newest: null, nextCursor: { epoch: 'e', sequence: 0 } },
    hasOlder: false,
    hasNewer: false
  }) as unknown as AgentSessionHistoryPage

const filler = (n: number): AgentJournalRenderItem[] =>
  Array.from({ length: n }, (_, i) =>
    say(
      `f${sequence + 1}-${i}`,
      i % 2 ? 'assistant' : 'user',
      `Plain talk number ${i} about the weather and lunch.`
    )
  )

describe('looking back in a chat', () => {
  it('reads words as a person does: no filler, plurals alike, a number whole', () => {
    expect(termsOf('What was the plot size, 2.5 acres?')).toEqual(['plot', 'size', '2.5', 'acre'])
    expect(termsOf('a b 7')).toEqual(['7'])
  })

  it('finds a number that stands only in the result of a step', () => {
    sequence = 0
    const record = createChatRecord()
    record.add(
      page([
        ...filler(30),
        say('u', 'user', 'Read the soil report please'),
        tool(
          'r',
          { file_path: 'C:\\x\\soil report.pdf' },
          'Bearing capacity: 187 kN per square metre at 3 m depth.'
        ),
        ...filler(30)
      ])
    )
    const found = record.find('what is the bearing capacity in the soil report')
    expect(found[0]).toMatchObject({ who: 'step' })
    expect(found[0].text).toContain('187 kN')
  })

  it('finds a sentence said 50 messages back, and an exact number counts double', () => {
    sequence = 0
    const record = createChatRecord()
    record.add(
      page([
        say('a', 'user', 'The plot is 2.5 acres and faces east.'),
        ...filler(50),
        say('b', 'user', 'A plot of land is nice')
      ])
    )
    const found = record.find('2.5 acres')
    expect(found[0].text).toContain('2.5 acres')
    expect(found[0].who).toBe('owner')
  })

  it('answers an empty list when nothing matches, and never hands back a secret', () => {
    sequence = 0
    const record = createChatRecord()
    record.add(page([say('a', 'user', 'my key is sk-ant-abc123def456 for the plot')]))
    expect(record.find('zebra giraffe')).toEqual([])
    expect(JSON.stringify(record.find('key plot'))).not.toContain('sk-ant-abc123')
  })

  it('puts the newer first when the score is the same, and keeps to 4,000 characters', () => {
    sequence = 0
    const record = createChatRecord()
    record.add(
      page(
        Array.from({ length: 12 }, (_, i) =>
          say(`m${i}`, 'user', `roof colour ${'x'.repeat(i === 0 ? 5 : 5)} ${'pad '.repeat(150)}`)
        )
      )
    )
    const found = record.find('roof colour', 12)
    expect(found[0].itemId).toBe('m11')
    expect(found.reduce((sum, piece) => sum + piece.text.length, 0)).toBeLessThanOrEqual(4000)
    expect(found.every((piece) => piece.text.length <= 620)).toBe(true)
  })

  it('knows a hit is cut, and searches the whole item once it is supplied', () => {
    sequence = 0
    const record = createChatRecord()
    const cut = tool('c', { file_path: 'plan.txt' }, 'Section one. ', true)
    record.add(page([cut]))
    const first = record.find('foundation depth')
    expect(first).toEqual([])
    record.add(page([say('m', 'user', 'plan.txt foundation'), cut]))
    expect(record.find('section one')[0].cut).toBe(true)
    record.supply(
      tool(
        'c',
        { file_path: 'plan.txt' },
        'Section one. The foundation depth is 4.2 m below grade.'
      )
    )
    const found = record.find('foundation depth')
    expect(found[0].text).toContain('4.2 m')
    expect(found[0].cut).toBe(false)
  })

  it('looks through a chat of 20,000 entries in under 100 ms', () => {
    sequence = 0
    const record = createChatRecord()
    const items = filler(20_000)
    items[12_345] = tool(
      'needle',
      { file_path: 'tests.log' },
      'Result: the pump flow is 42 litres per second.'
    )
    record.add(page(items))
    const built = performance.now()
    record.find('pump flow') // builds the index
    const buildMs = performance.now() - built
    const began = performance.now()
    const found = record.find('pump flow litres')
    const ms = performance.now() - began
    console.log(
      `20,000 entries: index built in ${Math.round(buildMs)} ms, a look-up ${ms.toFixed(1)} ms`
    )
    expect(found[0].text).toContain('42 litres')
    expect(ms).toBeLessThan(100)
  })
})
