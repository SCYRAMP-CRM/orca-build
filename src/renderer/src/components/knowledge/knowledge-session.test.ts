// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import type { Card, KnowledgeCall, Mark } from './knowledge-types'
import { KnowledgeSession } from './knowledge-session'
import { TreeStore } from './tree/tree-store'

const words = {
  moved: 'moved',
  yours: 'yours',
  new: 'new',
  ghost: 'was here',
  more: String,
  inMain: String
}
const texts = {
  moved: String,
  added: String,
  taken: String,
  wentBack: String,
  undone: 'undone',
  loop: 'loop',
  failed: 'failed'
}

/** A small engine: every node by its name, with its parent. An undo names the moved node only, not its parents. */
function smallEngine(): KnowledgeCall {
  const parents = new Map<string, string | null>([
    ['Company', null],
    ['Services', 'Company'],
    ['Product', 'Company'],
    ['Teaching', 'Services'],
    ['Reading', 'Services'],
    ['App', 'Product']
  ])
  const marks = new Map<string, Mark>([['App', 'yours']])
  let change = 1
  let before: [string, string | null] = ['', null]
  const below = (id: string | null): string[] =>
    [...parents].filter(([, parent]) => parent === id).map(([name]) => name)
  const card = (id: string): Card => ({
    id,
    name: id,
    kind: 'thing',
    parent: parents.get(id) ?? null,
    rel: 'part',
    step: null,
    order: id,
    children: below(id).length,
    below: below(id).length,
    mark: marks.get(id) ?? null,
    main: null,
    ghost: false,
    changedAt: '',
    missing: [],
    shared: false
  })
  const answers: Record<string, (sent: Record<string, unknown>) => unknown> = {
    health: () => ({ ready: true, nodes: parents.size, meaning: 'ready', change }),
    'structure.list': () => ({
      structures: [
        { id: 'main', name: 'Main', kind: 'main', owner: 'ai', placed: 6, notPlaced: 0 },
        { id: 'mine', name: 'Mine', kind: 'changes', owner: 'owner', placed: 6, notPlaced: 0 }
      ],
      current: 'mine',
      me: { name: 'owner', owner: true }
    }),
    'structure.use': () => ({ current: 'mine' }),
    'tree.open': ({ node, nodes, depth }) => {
      let level: (string | null)[] = Array.isArray(nodes)
        ? nodes
        : [node === null ? null : String(node)]
      const cards: Card[] = []
      for (let i = 0; i < Number(depth ?? 1); i++) {
        const next = level.flatMap(below)
        cards.push(...next.map(card))
        level = next
      }
      return { cards, more: {}, change }
    },
    'tree.path': ({ node }) => {
      const path: { id: string; name: string }[] = []
      for (let at: string | null = String(node); at; at = parents.get(at) ?? null) {
        path.unshift({ id: at, name: at })
      }
      return { path }
    },
    'node.move': ({ id, parent }) => {
      before = [String(id), parents.get(String(id)) ?? null]
      parents.set(String(id), String(parent))
      return { cards: [card(String(id))], change: ++change }
    },
    undo: () => {
      parents.set(...before)
      return { change: ++change }
    },
    'changes.after': () => ({ change, nodes: [before[0]], structures: [] })
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- the answers are untyped on purpose, as on the wire
  return (async (method: string, sent: Record<string, unknown>) =>
    answers[method](sent)) as KnowledgeCall
}

async function opened(): Promise<KnowledgeSession> {
  const session = new KnowledgeSession(smallEngine(), new TreeStore(words), texts)
  await session.start({ structure: null, node: null })
  return session
}

describe('the page and the engine', () => {
  beforeEach(() => localStorage.clear())

  it('keeps a node on the screen when the engine does not name the parent it goes to', async () => {
    const session = await opened()
    const above = (): string | undefined => session.store.get('Teaching')?.parent?.key
    await session.move(session.store.get('Teaching')!.card, { parent: 'Product', after: undefined })
    expect(above()).toBe('Product')
    await session.undo()
    expect(above()).toBe('Services')
    session.close()
  })

  it('shows colours only in Differences', async () => {
    const session = await opened()
    expect(session.store.get('App')?.word).toBe('')
    await session.use('mine', true)
    expect(session.store.get('App')?.word).toBe('yours')
    session.close()
  })
})
