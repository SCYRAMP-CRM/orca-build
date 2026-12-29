import { describe, expect, it } from 'vitest'
import type { AgentSessionHistoryPage } from '../../../../shared/agent-session/agent-session-wire'
import type {
  AgentJournalItemBody,
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { agentJournalSubmissionKey } from '../../../../shared/agent-session/journal/agent-session-journal-item-key'
import { createChatRecord } from './chat-voice-record'
import { digestOf, SHORT_TEXT, WHOLE_CHARS } from './chat-voice-record-words'

let sequence = 0
function item(
  itemId: string,
  body: Record<string, unknown>,
  extra: Record<string, unknown> = {}
): AgentJournalRenderItem {
  sequence += 1
  return {
    itemId,
    revision: 1,
    body: body as unknown as AgentJournalItemBody,
    sequence,
    observedAt: 1_000_000 - sequence * 10,
    ...extra
  } as AgentJournalRenderItem
}
const say = (
  id: string,
  role: string,
  text: string,
  extra: Record<string, unknown> = {},
  scope: Record<string, unknown> = {}
) => item(id, { kind: 'message', role, blocks: [{ type: 'text', text }], ...extra }, scope)
const turnRow = (id: string, state: string, extra: Record<string, unknown> = {}) =>
  item(id, { kind: 'turn', turnId: `t-${id}`, state, ...extra })
const inTurn = (turnItemId: string) => ({ turnScope: { kind: 'turn', turnItemId } })

function page(
  items: AgentJournalRenderItem[],
  extra: Partial<AgentSessionHistoryPage> = {}
): AgentSessionHistoryPage {
  return {
    sessionId: 's',
    epoch: 'e',
    direction: 'tail',
    items,
    removedItemIds: [],
    submissions: [],
    window: { oldest: null, newest: null, nextCursor: { epoch: 'e', sequence: 0 } },
    hasOlder: false,
    hasNewer: false,
    ...extra
  } as unknown as AgentSessionHistoryPage
}

describe('the live record of one chat', () => {
  it('orders by sequence, not by the clock, and joins pages from either side', () => {
    sequence = 0
    const first = say('a', 'user', 'first')
    const second = say('b', 'assistant', 'second')
    const third = say('c', 'user', 'third')
    const record = createChatRecord()
    record.add(page([third]))
    record.add(page([first, second], { direction: 'before' }))
    expect(record.view().entries.map((entry) => entry.text)).toEqual(['first', 'second', 'third'])
  })

  it('replaces a revised item, drops a removed one and ignores an older revision', () => {
    sequence = 0
    const record = createChatRecord()
    const a = say('a', 'assistant', 'one')
    record.add(page([a, say('b', 'user', 'keep')]))
    record.add(page([{ ...a, revision: 2, body: say('a', 'assistant', 'two').body }]))
    record.add(page([a]))
    expect(record.view().entries.map((entry) => entry.text)).toEqual(['two', 'keep'])
    record.add(page([], { direction: 'after', removedItemIds: ['a'] }))
    expect(record.view().entries.map((entry) => entry.text)).toEqual(['keep'])
  })

  it('tells mail from the owner, and a spoken message', () => {
    sequence = 0
    const record = createChatRecord()
    record.add(
      page([
        say('a', 'user', 'typed'),
        say('b', 'user', 'said', { spoken: { call: [] } }),
        say('c', 'user', 'report', { from: { kind: 'agent', senders: [], orchestration: null } })
      ])
    )
    const [typed, said, mail] = record.view().entries
    expect([typed.who, said.who, mail.who]).toEqual(['owner', 'owner', 'mail'])
    expect([typed.spoken, said.spoken, mail.spoken]).toEqual([undefined, true, undefined])
  })

  it("names an owner's message by the send's own key, whether it is the placeholder or the provider's echo", () => {
    sequence = 0
    const submission = {
      clientMessageId: 'op-1',
      providerItemId: 'provider-1',
      dispatchState: 'accepted'
    } as AgentJournalSubmission
    const record = createChatRecord()
    record.add(page([say('provider-1', 'user', 'make it taller')], { submissions: [submission] }))
    expect(record.view().entries[0].id).toBe(agentJournalSubmissionKey('op-1'))
  })

  it('lists the steps of a running turn one by one, and collapses a finished turn into one line', () => {
    sequence = 0
    const items = [
      say('u', 'user', 'build it'),
      turnRow('T', 'running', { userItemId: 'u' }),
      ...Array.from({ length: 40 }, (_, i) =>
        item(
          `s${i}`,
          {
            kind: 'tool-call',
            name: 'Read',
            input: { file_path: `C:\\x\\f${i}.txt` },
            state: i === 39 ? 'running' : 'completed'
          },
          inTurn('T')
        )
      )
    ]
    const record = createChatRecord()
    record.add(page(items))
    const running = record.view().entries
    expect(running.filter((entry) => entry.who === 'step')).toHaveLength(30)
    expect(running.at(-1)).toMatchObject({ who: 'step', text: 'read f39.txt, still running' })
    const early = running.find((entry) => entry.who === 'steps')
    expect(early).toMatchObject({ id: 'steps:T:early', rev: 'early' })
    record.add(
      page([
        {
          ...items[1],
          revision: 2,
          body: { ...items[1].body, state: 'completed' }
        } as AgentJournalRenderItem,
        item('d', { kind: 'diff', path: 'C:\\x\\plan.ts', patch: {} }, inTurn('T'))
      ])
    )
    const done = record.view().entries
    expect(done.some((entry) => entry.who === 'step')).toBe(false)
    expect(done.find((entry) => entry.who === 'steps')).toMatchObject({
      id: 'steps:T',
      text: '41 steps; files changed: plan.ts; files read: f0.txt, f1.txt, f2.txt, f3.txt, f4.txt, …'
    })
  })

  it('keeps no path or command text in a step, and no secret in any text', () => {
    sequence = 0
    const record = createChatRecord()
    record.add(
      page([
        say('u', 'user', 'my key is sk-ant-abcdef123456'),
        turnRow('T', 'running'),
        item(
          's1',
          {
            kind: 'tool-call',
            name: 'Bash',
            input: { command: 'curl -H secret https://x' },
            state: 'running'
          },
          inTurn('T')
        )
      ])
    )
    const text = JSON.stringify(record.view())
    expect(text).not.toContain('sk-ant-abcdef')
    expect(text).not.toContain('curl')
    expect(record.view().entries.at(-1)?.text).toBe('ran a command, still running')
  })

  it('keeps an answer being written short and open, then whole when the turn ends', () => {
    sequence = 0
    const long = 'word '.repeat(400)
    const record = createChatRecord()
    record.add(
      page([
        say('u', 'user', 'q'),
        turnRow('T', 'running'),
        say('r', 'assistant', long, {}, inTurn('T'))
      ])
    )
    const writing = record.view().entries.at(-1)!
    expect(writing.open).toBe(true)
    expect(writing.text.length).toBe(600)
    record.add(page([{ ...turnRow('T', 'completed'), itemId: 'T', revision: 2 }]))
    const done = record.view().entries.at(-1)!
    expect(done.open).toBeUndefined()
    expect(done.text.length).toBe(long.trim().length)
    expect(done.rev).toBe(digestOf(long.trim()))
  })

  it('gives 48,000 characters whole, then beginnings, and counts the rest; rev stays when a message is only shortened', () => {
    sequence = 0
    const body = 'x'.repeat(1000)
    const items = Array.from({ length: 400 }, (_, i) =>
      say(`m${i}`, i % 2 ? 'assistant' : 'user', `${i} ${body}`)
    )
    const record = createChatRecord()
    record.add(page(items.slice(300)))
    const before = record.view()
    expect(before.older).toBe(0)
    record.add(page(items.slice(0, 300), { direction: 'before' }))
    const view = record.view(true)
    const whole = view.entries.filter((entry) => !entry.short)
    const short = view.entries.filter((entry) => entry.short)
    expect(whole.reduce((sum, entry) => sum + entry.text.length, 0)).toBeLessThan(
      WHOLE_CHARS + 1100
    )
    expect(whole.length).toBeGreaterThanOrEqual(47)
    expect(short.every((entry) => entry.text.length <= SHORT_TEXT + 1)).toBe(true)
    expect(short.length).toBeGreaterThan(50)
    expect(view.older).toBe(400 - whole.length - short.length)
    expect(view.more).toBe(true)
    const shortened = view.entries.find((entry) => entry.short)!
    expect(shortened.rev).toBe(digestOf(`${shortened.id.slice(1)} ${body}`))
  })

  it('drops steps before messages when the budget is short', () => {
    sequence = 0
    const items: AgentJournalRenderItem[] = []
    for (let i = 0; i < 200; i += 1) {
      items.push(say(`u${i}`, 'user', `ask ${i}`), turnRow(`T${i}`, 'completed'))
      items.push(
        item(
          `s${i}`,
          {
            kind: 'tool-call',
            name: 'Edit',
            input: {
              file_path: `/x/budget test file number ${i} with a long readable name for the voice.txt`
            },
            state: 'completed'
          },
          inTurn(`T${i}`)
        )
      )
      items.push(say(`a${i}`, 'assistant', `answer ${i}`, {}, inTurn(`T${i}`)))
    }
    const record = createChatRecord()
    record.add(page(items))
    const entries = record.view().entries
    expect(entries.filter((entry) => entry.who === 'owner')).toHaveLength(200)
    expect(entries.filter((entry) => entry.who === 'steps').length).toBeLessThan(200)
    expect(entries.at(-1)?.text).toBe('answer 199')
  })

  it('notes a turn that failed and a question that was answered', () => {
    sequence = 0
    const record = createChatRecord()
    record.add(
      page([
        say('u', 'user', 'go'),
        turnRow('T', 'completed', { outcome: 'failure' }),
        item('q', {
          kind: 'question',
          question: 'Which roof?',
          options: [{ id: 'o1', label: 'Red' }],
          resolution: { state: 'resolved', selectedOptionId: 'o1' }
        })
      ])
    )
    const notes = record.view().entries.filter((entry) => entry.who === 'note')
    expect(notes.map((entry) => entry.text)).toEqual([
      'A turn did not finish',
      'You asked: Which roof? (Red)'
    ])
  })

  it('gives the same view again when nothing new was read, and a new one when something was', () => {
    sequence = 0
    const record = createChatRecord()
    const first = say('a', 'user', 'one')
    record.add(page([first]))
    const view = record.view()
    record.add(page([first]))
    expect(record.view()).toBe(view)
    record.add(page([say('b', 'assistant', 'two')]))
    expect(record.view().entries).toHaveLength(2)
  })
})

describe('the end of a long turn whose own row is off the page (item 357)', () => {
  it('counts the last answer as written once the page says the turn is over', () => {
    sequence = 0
    const turn = turnRow('turn', 'running')
    const answer = say('a', 'assistant', 'All ten survey parts are in.', {}, inTurn('turn'))
    const record = createChatRecord()
    record.add(page([turn, answer]))
    expect(record.view().entries.at(-1)).toMatchObject({ open: true })
    record.add(
      page([answer], {
        latestTurn: {
          itemId: 'turn',
          observedAt: turn.observedAt,
          turn: { turnId: 't-turn', state: 'completed' }
        }
      } as Partial<AgentSessionHistoryPage>)
    )
    expect(record.view().entries.at(-1)?.open).toBeUndefined()
  })
})
