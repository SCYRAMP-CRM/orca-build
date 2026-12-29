import assert from 'node:assert/strict'
import { expect, test } from 'vitest'
import type { Numbers } from '../apply-plan.ts'
import type { Claude, Engine, Loose, Unit } from '../types.ts'
import { type Drawn, putFacts } from '../understand.ts'

// Made-up: a fake engine that says the tree already holds another price, and a fake model that calls it "against".
const unit = (kind: Unit['source']['kind'], isPrivate: boolean): Unit => ({
  key: `${kind}:1`,
  kind: kind === 'chat' ? 'chat' : 'text',
  title: 'Made-up talk',
  text: 'x',
  at: '2026-12-20T10:00:00Z',
  node: null,
  source: { kind, ref: 'made-up-ref', title: 'Made-up talk' },
  from: [],
  private: isPrivate
})
const fake = (calls: { method: string; params: Loose }[]): Engine => ({
  call: async (method, params) => {
    calls.push({ method, params })
    if (method === 'many') {
      return {
        results: (params.calls as { method: string }[]).map(() => ({
          data: {
            verdict: 'contradiction',
            found: [
              {
                fact: 'f_old',
                text: 'A class costs Rs 4000.',
                node: { id: 'n_1', name: 'Teaching' }
              }
            ]
          }
        }))
      } as never
    }
    return { id: 'g_1' } as never
  }
})
const model = (): Claude => ({
  room: 100_000,
  models: { small: 'a', large: 'b' },
  ask: async () => ({
    text: '{"i":1,"v":"against"}',
    tokensIn: 1,
    tokensOut: 1,
    weekPercent: null
  }),
  end: async () => {}
})

test('a question from a chat carries the old fact and is marked private; one from a record is not', async () => {
  for (const [kind, isPrivate] of [
    ['chat', true],
    ['crm', false]
  ] as const) {
    const calls: { method: string; params: Loose }[] = []
    const drawn: Drawn = {
      unit: unit(kind, isPrivate),
      text: 'A class costs Rs 4500.',
      node: 'n_1',
      sure: 0.8,
      topic: 't'
    }
    const numbers: Numbers = {}
    await putFacts(fake(calls), model(), [drawn], numbers)
    const asked = calls.find((call) => call.method === 'suggest.add')
    assert.ok(asked, 'a question was added')
    const [was, now] = asked.params.payload.says
    expect(was).toEqual({ text: 'A class costs Rs 4000.', fact: 'f_old' })
    expect(now.text).toBe('A class costs Rs 4500.')
    expect(now.source).toMatchObject({ kind, ref: 'made-up-ref' })
    expect(now.private).toBe(isPrivate ? true : undefined)
    expect(numbers.questions).toBe(1)
  }
})
