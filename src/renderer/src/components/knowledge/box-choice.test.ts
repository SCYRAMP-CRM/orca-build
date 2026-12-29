import { describe, expect, it } from 'vitest'
import { boxChoices } from './box-choice'
import type { Card, Hit } from './knowledge-types'

const card: Card = {
  id: 'n_1',
  name: 'Teaching',
  kind: 'thing',
  parent: null,
  rel: 'part',
  step: null,
  order: 'a',
  children: 0,
  below: 0,
  mark: null,
  main: null,
  ghost: false,
  changedAt: '',
  missing: [],
  shared: false
}
const hit = (why: Hit['why']): Hit => ({ why, card, path: [], snippet: null, in: 'node' })
const kinds = (text: string, hits: Hit[] = [], mayAdd = true): string[] =>
  boxChoices(text, hits, mayAdd).map((one) => one.kind)

describe('what Enter does in the one box', () => {
  it('goes to a node whose name fits, asks a question, and offers to add the rest', () => {
    expect(kinds('teaching', [hit('name')])[0]).toBe('node')
    expect(kinds('How do we earn money?', [hit('name')])[0]).toBe('ask')
    expect(kinds('kitna time lagta hai', [])[0]).toBe('ask')
    expect(kinds('A study takes six weeks', [hit('words')])[0]).toBe('add')
  })

  it('never offers to add where the person may only look', () => {
    expect(kinds('A study takes six weeks', [], false)).toEqual(['ask'])
  })
})
