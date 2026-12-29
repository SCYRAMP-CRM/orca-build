import { describe, expect, it } from 'vitest'
import { answerFromLookup, notSure } from './answer-from-lookup'
import type { Answer, Card, Lookup } from './knowledge-types'

const used = [{ node: 'n_1', fact: 'f_1', text: 'A study costs 50,000 rupees.', source: null }]
const sure: Lookup = {
  verdict: 'sure',
  text: 'A study costs 50,000 rupees.',
  say: 'A study costs 50,000 rupees.',
  used,
  about: null,
  asOf: null,
  figures: null
}
const guess = (kind: Answer['kind'], over: Partial<Answer> = {}): Answer => ({
  kind,
  text: 'It costs a lot.',
  used,
  light: ['n_1'],
  choices: [],
  open: null,
  figures: null,
  nearest: [],
  asOf: null,
  ...over
})
const card = { id: 'n_1', name: 'Consultancy' } as Card

describe('the ask box follows the strict look-up', () => {
  it('shows a sure look-up as an answer and lights the nodes it used', () => {
    const answer = answerFromLookup(sure)
    expect(answer).toMatchObject({ kind: 'answer', text: sure.text, light: ['n_1'], used })
  })

  it('keeps a page to open, a choice and figures from the older routing', () => {
    for (const kind of ['open', 'choose', 'figures'] as const) {
      const one = guess(kind)
      expect(notSure(one, () => card)).toBe(one)
    }
  })

  it('drops a sentence the older routing wrote when the look-up was not sure', () => {
    const answer = notSure(guess('answer'), () => card)
    expect(answer).toMatchObject({ kind: 'not_in_tree', text: '', used: [], light: [] })
    expect(answer.nearest).toEqual([card])
  })

  it('keeps the plain "nothing there says" sentence of the older routing', () => {
    const answer = notSure(
      guess('not_in_tree', { text: 'Costs is in the tree, but nothing there says "price".' }),
      () => undefined
    )
    expect(answer.text).toContain('nothing there says')
  })
})
