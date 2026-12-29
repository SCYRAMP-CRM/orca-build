import assert from 'node:assert/strict'
import { test } from 'vitest'
import { checkMoves, type Limits, type NewGroup } from '../arrange-check.ts'
import type { Spot } from '../outline.ts'

const spots = new Map<string, Spot>()
const spot = (id: string, parent: string | null, more: Partial<Spot> = {}): void => {
  spots.set(id, {
    id,
    name: id,
    kind: 'thing',
    parent,
    children: 0,
    depth: parent ? 1 : 0,
    byPerson: false,
    rel: 'part',
    ...more
  })
}
spot('root', null, { children: 4 })
spot('a', 'root', { kind: 'group', children: 2 })
spot('b', 'root', { kind: 'group', children: 3 })
spot('mine', 'root', { byPerson: true })
for (const id of ['a1', 'a2']) {
  spot(id, 'a')
}
for (const id of ['b1', 'b2', 'b3']) {
  spot(id, 'b')
}
const free: Limits = { movesOfSettled: Infinity, settled: () => false, resting: () => false }
const move = (id: string, parent: string) => ({ id, parent, fromCrowded: false })
const kept = (moves: ReturnType<typeof move>[], groups: NewGroup[] = [], limits = free): string[] =>
  checkMoves(spots, { moves, groups, renames: [] }, limits).moves.map(
    (entry) => `${entry.id}>${entry.parent}`
  )

test('a model’s wish that breaks a rule is dropped', () => {
  assert.deepEqual(
    kept([
      move('mine', 'a'),
      move('root', 'a'),
      move('ghost', 'a'),
      move('b1', 'nowhere'),
      move('b1', 'b')
    ]),
    []
  )
  assert.deepEqual(kept([move('a', 'a1')]), [])
  assert.deepEqual(kept([move('a', 'b1'), move('b', 'a1')]), ['a>b1'])
})
test('no group with a single child is made, and none is left with one', () => {
  const group = { key: 'g', name: 'G', parent: 'b', fromCrowded: false }
  assert.deepEqual(kept([move('b1', 'g')], [group]), [])
  assert.deepEqual(
    checkMoves(spots, { moves: [move('b1', 'g')], groups: [group], renames: [] }, free).groups,
    []
  )
  assert.deepEqual(kept([move('a1', 'b')]), [])
  assert.deepEqual(kept([move('b1', 'a')]), ['b1>a'])
})
test('what is settled moves rarely, and what moved a short while ago not at all', () => {
  assert.deepEqual(kept([move('b1', 'a')], [], { ...free, resting: () => true }), [])
  assert.deepEqual(
    kept([move('b1', 'a'), move('a1', 'root')], [], {
      ...free,
      settled: () => true,
      movesOfSettled: 1
    }),
    ['b1>a']
  )
})
