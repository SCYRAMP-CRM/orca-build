import { describe, expect, it } from 'vitest'
import { TestTree } from './engine-test-tree.ts'
import { KnowledgeFault } from './fault.ts'
import { placesAt } from './tree-reads.ts'
import { View } from './view.ts'
import type { Row } from './store.ts'

/** The same numbers every run, so a failure can be repeated from its seed. */
function numbers(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 2 ** 32) * below)
  }
}

/** A view that was patched change by change must equal one built from nothing. */
const shapeOf = (view: View) => ({
  spots: [...view.spots.entries()].sort((a, b) => a[0] - b[0]),
  kids: [...view.kids.entries()].filter(([, list]) => list.length > 0).sort((a, b) => a[0] - b[0]),
  below: [...view.below.entries()].filter(([, count]) => count > 0).sort((a, b) => a[0] - b[0]),
  unplaced: [...view.unplaced].sort((a, b) => a - b)
})

/** Every living node stands in exactly one place, in no ring, and counts add up. */
function whole(tree: TestTree): void {
  const { core } = tree.engine
  const main = core.memory.main.places
  for (const id of main.keys()) {
    let steps = 0
    for (let at = id; at !== 0 && steps <= main.size; steps++) {
      at = core.memory.living(main, main.get(at)?.parent ?? 0)
    }
    expect(steps, 'no ring in Main').toBeLessThanOrEqual(main.size)
  }
  const live = [...core.memory.nodes.values()].filter((node) => node.state === 'live').length
  for (const structure of core.memory.structures.values()) {
    const view = core.views.get(structure, 'owner')

    expect(view.spots.size + view.unplaced.size).toBe(live)
    expect(shapeOf(view)).toEqual(shapeOf(new View(core.memory, structure, 'owner')))
    expect(view.branch(0).length - 1).toBe(view.spots.size)
    expect(view.below.get(0) ?? 0).toBe(view.spots.size)
    const stored = placesAt(core, structure.id, core.lastChange())
    expect([...structure.places.entries()].sort()).toEqual([...stored.entries()].sort())
  }
}

const SEEDS = Array.from({ length: Number(process.env.KNOWLEDGE_SEEDS ?? 6) }, (_, i) => i + 1)

describe.each(SEEDS)('600 random changes, seed %i', (seed) => {
  it('never loses a node, makes a ring, or differs from the file', async () => {
    const tree = new TestTree()
    const pick = numbers(seed)
    const ids: string[] = []
    const one = (): string => ids[pick(ids.length)]!
    const some = (): string | null => (pick(8) === 0 ? null : one())
    try {
      const mine = (await tree.owner('structure.create', { kind: 'changes' })).id
      const blank = (await tree.owner('structure.create', { kind: 'blank' })).id
      const where = (): string => ['main', 'main', mine, blank][pick(4)]!
      await tree.add('n', null)
      ids.push(tree.ids.n!)
      const undoable: number[] = []
      const marks: { change: number; outline: string }[] = []
      const acts: (() => Promise<unknown>)[] = [
        () => tree.owner('node.move', { structure: where(), id: one(), parent: some() }),
        () =>
          tree.owner('node.move', { structure: where(), id: one(), parent: some(), after: null }),
        () => tree.owner('node.unplace', { structure: [mine, blank][pick(2)], id: one() }),
        () => tree.owner('structure.takeBranch', { structure: blank, node: one(), parent: some() }),
        () => tree.owner('undo', { change: undoable[pick(undoable.length)] ?? 1 }),
        () =>
          tree.owner('version.back', {
            structure: where(),
            node: some(),
            to: pick(tree.engine.core.lastChange())
          }),
        () => (pick(4) === 0 ? tree.owner('node.retire', { id: one() }) : Promise.resolve()),
        () =>
          pick(4) === 0 ? tree.owner('node.merge', { id: one(), into: one() }) : Promise.resolve(),
        () =>
          tree.worker('main.apply', {
            title: 't',
            moves: [
              { id: one(), parent: some() },
              { id: one(), parent: some() }
            ]
          }),
        () => tree.owner('node.fine', { structure: mine, id: one() })
      ]
      for (let i = 0; i < 600; i++) {
        try {
          const out: Row =
            pick(3) === 0
              ? await tree.owner('node.add', {
                  structure: where(),
                  name: `n${i}`,
                  parent: some(),
                  anyway: true
                })
              : ((await acts[pick(acts.length)]!()) as Row)
          if (out?.card && out.result === 'added') {
            ids.push(out.card.id)
          }
          if (out?.change) {
            undoable.push(out.change)
          }
        } catch (error) {
          expect(error, String((error as Error).stack)).toBeInstanceOf(KnowledgeFault)
        }
        if (i % 20 === 0) {
          whole(tree)
        }
        if (i % 150 === 0) {
          const at = tree.engine.core.lastChange()
          marks.push({
            change: at,
            outline: JSON.stringify([...placesAt(tree.engine.core, 0, at)].sort())
          })
        }
      }
      whole(tree)
      for (const mark of marks) {
        const again = JSON.stringify([...placesAt(tree.engine.core, 0, mark.change)].sort())
        expect(again).toBe(mark.outline)
      }
      const before = tree.engine.core.store.get('select count(*) c from node')!.c
      tree.restart()
      whole(tree)
      expect(tree.engine.core.store.get('select count(*) c from node')!.c).toBe(before)
    } finally {
      tree.end()
    }
  })
})
