import { describe, expect, it } from 'vitest'
import type { CopyNote } from './notes-copy-types'
import {
  diffOutbox,
  queueCreate,
  queueEdit,
  queueRemove,
  queueReorder,
  renameInOutbox,
  type Queue
} from './notes-outbox'
import { restoreOrder } from './web-notes-model'

const synced = (id: string): CopyNote => ({
  id,
  title: 'T',
  content: 'c',
  createdAt: '',
  updatedAt: '2026-12-18T10:00:00Z',
  remote: { title: 'T', content: 'c', updatedAt: '2026-12-18T10:00:00Z' },
  rev: 0
})
const local = (id: string): CopyNote => ({ ...synced(id), remote: null })
const empty: Queue = { outbox: [], nextSeq: 1 }
const none = new Set<number>()

describe('the waiting list', () => {
  it('folds many edits of one note into one update, in its first place', () => {
    let q = queueEdit(empty, { ...synced('a'), content: 'x' }, none)
    q = queueEdit(q, { ...synced('b'), content: 'y' }, none)
    q = queueEdit(q, { ...synced('a'), content: 'xx' }, none)
    expect(q.outbox.map((op) => [op.seq, op.kind, 'content' in op ? op.content : ''])).toEqual([
      [1, 'update', 'xx'],
      [2, 'update', 'y']
    ])
  })

  it('typing back to what the CRM has leaves nothing to send', () => {
    let q = queueEdit(empty, { ...synced('a'), content: 'x' }, none)
    q = queueEdit(q, synced('a'), none)
    expect(q.outbox).toEqual([])
  })

  it('an edit while the update is on its way goes after it as its own call', () => {
    let q = queueEdit(empty, { ...synced('a'), content: 'x' }, none)
    q = queueEdit(q, { ...synced('a'), content: 'xy' }, new Set([1]))
    expect(q.outbox.map((op) => op.seq)).toEqual([1, 2])
  })

  it('a note made here is one create with its latest text', () => {
    let q = queueCreate(empty, local('local-1'))
    q = queueEdit(q, { ...local('local-1'), content: 'hello' }, none)
    expect(q.outbox).toHaveLength(1)
    expect(q.outbox[0]).toMatchObject({ kind: 'create', content: 'hello' })
  })

  it('deleting a note the CRM never saw sends nothing; deleting a known one drops its edits', () => {
    let q = queueCreate(empty, local('local-1'))
    q = queueRemove(q, 'local-1', false, none)
    expect(q.outbox).toEqual([])
    q = queueEdit(q, { ...synced('a'), content: 'x' }, none)
    q = queueRemove(q, 'a', true, none)
    expect(q.outbox.map((op) => op.kind)).toEqual(['remove'])
  })

  it('keeps only the last order', () => {
    let q = queueReorder(empty, ['a', 'b'], none)
    q = queueReorder(q, ['b', 'a'], none)
    expect(q.outbox).toHaveLength(1)
    expect(q.outbox[0]).toMatchObject({ kind: 'reorder', ids: ['b', 'a'] })
  })

  it('renames a made-here id in every waiting call', () => {
    let q = queueCreate(empty, local('local-1'))
    q = queueReorder(q, ['local-1', 'a'], none)
    const renamed = renameInOutbox(q.outbox, 'local-1', 'real')
    expect(renamed[1]).toMatchObject({ ids: ['real', 'a'] })
  })

  it('diffs by call', () => {
    const q1 = queueEdit(empty, { ...synced('a'), content: 'x' }, none)
    const q2 = queueEdit(q1, { ...synced('a'), content: 'xx' }, none)
    const d = diffOutbox(q1.outbox, q2.outbox)
    expect(d.putOps).toHaveLength(1)
    expect(d.deleteOps).toEqual([])
    expect(diffOutbox(q2.outbox, [])).toMatchObject({ deleteOps: [1] })
  })
})

describe('restoreOrder', () => {
  it('puts the old order back but keeps notes added or removed meanwhile', () => {
    expect(restoreOrder(['x', 'b', 'a', 'c'], ['a', 'b', 'c'])).toEqual(['x', 'a', 'b', 'c'])
    expect(restoreOrder(['b', 'c'], ['a', 'b', 'c'])).toEqual(['b', 'c'])
  })
})
