import assert from 'node:assert/strict'
import { test } from 'vitest'
import {
  claudeFromOrca,
  jsonLines,
  limitToday,
  noClaude,
  type OrcaCall,
  spentToday,
  withBudget
} from '../claude.ts'
import { WorkerState } from '../state.ts'
import { type Engine, type Loose, StopForNow } from '../types.ts'

function orca(answers: Record<string, (params: Loose) => unknown>): {
  call: OrcaCall
  asked: string[]
} {
  const asked: string[] = []
  return {
    asked,
    call: async (method, params) => {
      asked.push(method)
      return answers[method]!(params)
    }
  }
}
const lent = {
  ticket: 'made-up-ticket',
  models: { small: 'claude-haiku-5-5', large: 'claude-sonnet-5-5' }
}
const question = { model: 'small' as const, system: 's', prompt: 'p' }

test('words and counts come back, and the talk is given back at the end', async () => {
  let part = 0
  const { call, asked } = orca({
    'knowledgeClaude.start': () => ({ ok: true, talkId: 't' }),
    'knowledgeClaude.ask': (params) => (
      assert.equal(params.model, 'claude-haiku-5-5'),
      assert.equal(params.ticket, 'made-up-ticket'),
      { replyId: 'r' }
    ),
    'knowledgeClaude.read': () =>
      part++ === 0
        ? { text: 'one ', next: 4, done: false }
        : { text: 'two', next: 7, done: true, use: { tokensIn: 9, tokensOut: 2, weekPercent: 31 } },
    'knowledgeClaude.end': () => ({ ok: true })
  })
  const claude = claudeFromOrca(call, lent)
  assert.deepEqual(await claude.ask(question), {
    text: 'one two',
    tokensIn: 9,
    tokensOut: 2,
    weekPercent: 31
  })
  await claude.end()
  assert.equal(asked.at(-1), 'knowledgeClaude.end')
})

test('a talk that Orca ended for silence is started once more; a real refusal stops in plain words', async () => {
  let starts = 0
  const { call } = orca({
    'knowledgeClaude.start': () =>
      ++starts < 2
        ? { ok: true, talkId: 't' }
        : { ok: false, message: 'No Claude subscription is free right now.' },
    'knowledgeClaude.ask': () => ({ refused: 'There is no talk to answer for.' })
  })
  await assert.rejects(
    claudeFromOrca(call, lent).ask(question),
    (error) => error instanceof StopForNow && /is free/.test(error.message)
  )
  assert.equal(starts, 2)
})

test('a question that would pass the daily limit is not asked, and later nights get less than the first three', async () => {
  let asked = 0
  const state = new WorkerState(':memory:')
  const daily = { firstNights: 3, first: 3000, later: 500 }
  let now = new Date(2026, 11, 29)
  const engine: Engine = { call: async () => ({ left: 1e6, stop: false }) as Loose }
  const make = () =>
    withBudget(
      {
        room: 1e6,
        models: lent.models,
        ask: async () => (
          (asked += 1),
          { text: '', tokensIn: 900, tokensOut: 100, weekPercent: null }
        ),
        end: async () => {}
      },
      engine,
      {
        stopAtWeekPercent: 70,
        tokensToday: () => limitToday(state, daily, now),
        spend: (tokens) => spentToday(state, tokens, now)
      },
      () => {}
    )
  await make().ask(question)
  await assert.rejects(make().ask({ ...question, prompt: 'x'.repeat(9000) }), StopForNow)
  await make().ask(question)
  // 1000 of 3000 are left, and a question is taken to need 1500: over a restart of the worker too.
  await assert.rejects(make().ask(question), /daily limit/)
  assert.equal(asked, 2)
  for (const [date, limit] of [
    [30, 3000],
    [31, 3000],
    [32, 500],
    [29, 3000]
  ] as const) {
    now = new Date(2026, 11, date)
    assert.equal(limitToday(state, daily, now), limit)
  }
  state.close()
})

test('without Orca’s ticket nothing is asked and the run is told to wait', async () => {
  const engine: Engine = { call: async () => assert.fail('no book is kept for nothing') }
  const claude = withBudget(
    noClaude,
    engine,
    { stopAtWeekPercent: 70, tokensToday: () => 0, spend: () => 0 },
    () => {}
  )
  await assert.rejects(claude.ask(question), StopForNow)
})

test('broken lines of an answer are passed over', () => {
  assert.deepEqual(jsonLines('Sure:\n```\n{"a":1}\n- {"a":2},\n{"a":\n```'), [{ a: 1 }, { a: 2 }])
})
