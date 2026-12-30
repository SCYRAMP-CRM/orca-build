import { describe, expect, it } from 'vitest'
import {
  type AssistantTreeContext,
  type TreeDispatch,
  assistantRole,
  rootOf
} from './assistant-tree'

const A = 'assistant-chat'
const INST = 'instance-chat'

function context(
  rows: Record<string, TreeDispatch & { assignee: string | null }>,
  extra: Partial<AssistantTreeContext> = {}
): AssistantTreeContext {
  return {
    reader: {
      dispatchById: (id) => rows[id],
      dispatchOfSession: (session) =>
        Object.values(rows).findLast((row) => row.assignee === session)
    },
    book: {
      instances: [
        {
          sessionId: INST,
          name: 'Home 4 (Emails)',
          subject: 'Emails',
          madeByAssistant: true,
          createdAt: 1
        }
      ],
      free: []
    },
    assistantSessionId: A,
    canonical: (id) => id,
    ...extra
  }
}
const d = (
  id: string,
  assignee: string,
  creatorDispatch: string | null,
  creatorSession: string | null
) => ({
  id,
  assignee,
  creator_dispatch_id: creatorDispatch,
  creator_orca_session_id: creatorSession
})

describe('assistantRole', () => {
  it('knows the Assistant and its instances', () => {
    const c = context({})
    expect(assistantRole(c, A)).toBe('assistant')
    expect(assistantRole(c, INST)).toBe('instance')
    expect(assistantRole(c, 'someone')).toBeNull()
  })

  it('Assistant to worker to helper are all workers', () => {
    const c = context({
      d1: d('d1', 'w1', null, A),
      d2: d('d2', 'w2', 'd1', 'w1')
    })
    expect(assistantRole(c, 'w1')).toBe('worker')
    expect(assistantRole(c, 'w2')).toBe('worker')
  })

  it('an instance’s worker is a worker', () => {
    const c = context({ d1: d('d1', 'w1', null, INST) })
    expect(assistantRole(c, 'w1')).toBe('worker')
  })

  it('a free worker and its helper are not in the tree', () => {
    const rows = { d1: d('d1', 'w1', null, INST), d2: d('d2', 'w2', 'd1', 'w1') }
    const c = context(rows, {
      book: { ...context(rows).book, free: [{ dispatchId: 'd1', at: 1 }] }
    })
    expect(assistantRole(c, 'w1')).toBeNull()
    expect(assistantRole(c, 'w2')).toBeNull()
  })

  it('an unrelated worker is not in the tree', () => {
    const c = context({ d1: d('d1', 'w1', null, 'coordinator'), d2: d('d2', 'w2', 'd1', 'w1') })
    expect(assistantRole(c, 'w1')).toBeNull()
    expect(assistantRole(c, 'w2')).toBeNull()
  })

  it('a chain with a missing row is null, but a direct child of the Assistant stays a worker', () => {
    const c = context({
      d2: d('d2', 'w2', 'gone', 'w1'),
      d3: d('d3', 'w3', 'gone2', A),
      d4: d('d4', 'w4', 'd3', 'w3')
    })
    expect(assistantRole(c, 'w2')).toBeNull()
    expect(assistantRole(c, 'w3')).toBe('worker')
    expect(assistantRole(c, 'w4')).toBeNull()
  })

  it('a chain longer than 20 steps has no root', () => {
    const rows: Record<string, ReturnType<typeof d>> = {}
    for (let i = 0; i < 30; i += 1) {
      rows[`d${i}`] = d(`d${i}`, `w${i}`, i === 0 ? null : `d${i - 1}`, i === 0 ? A : `w${i - 1}`)
    }
    expect(rootOf(context(rows).reader, 'd29')).toBeNull()
    expect(assistantRole(context(rows), 'w29')).toBeNull()
    expect(assistantRole(context(rows), 'w3')).toBe('worker')
  })

  it('a loop in the records ends', () => {
    const c = context({ d1: d('d1', 'w1', 'd2', 'w2'), d2: d('d2', 'w2', 'd1', 'w1') })
    expect(assistantRole(c, 'w1')).toBeNull()
  })

  it('compares chats by their /clear root', () => {
    const lineage: Record<string, string> = { 'a-new': A, 'inst-new': INST }
    const canonical = (id: string) => lineage[id] ?? id
    const c = context({ d1: d('d1', 'w1', null, 'inst-new') }, { canonical })
    expect(assistantRole(c, 'a-new')).toBe('assistant')
    expect(assistantRole(c, 'inst-new')).toBe('instance')
    expect(assistantRole(c, 'w1')).toBe('worker')
  })
})
