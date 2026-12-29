// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import type { Card } from '../knowledge-types'
import { LayoutState, type LayoutAnswer } from './layout-state'
import { NODE_H } from './tree-layout'
import { TreeStore } from './tree-store'

const words = {
  moved: 'moved',
  yours: 'yours',
  new: 'new',
  ghost: 'was here',
  more: String,
  inMain: String
}

function randomFrom(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (state * 16807) % 2147483647
    return state % below
  }
}

function card(id: string, parent: string | null, more: Partial<Card> = {}): Card {
  return {
    id,
    name: `Node ${id}`,
    kind: 'thing',
    parent,
    rel: 'part',
    step: null,
    order: id,
    children: 1,
    below: 1,
    mark: null,
    main: null,
    ghost: false,
    changedAt: '',
    missing: [],
    shared: false,
    ...more
  }
}

/** Boxes by name, so two layouts with other handles can be compared. */
function boxes(store: TreeStore, answer: LayoutAnswer): Map<string, [number, number]> {
  const found = new Map<string, [number, number]>()
  for (const handle of answer.order) {
    found.set(store.byHandle[handle]!.key, [answer.x[handle], answer.y[handle]])
  }
  return found
}

/** What the page would show if it had been loaded afresh in this state. */
function afresh(store: TreeStore): Map<string, [number, number]> {
  const copy = new TreeStore(words)
  let level = store.roots
  copy.setChildren(
    '',
    level.map((node) => node.card),
    null
  )
  while (level.length > 0) {
    for (const node of level) {
      if (node.kids) {
        copy.setChildren(
          node.key,
          node.kids.map((kid) => kid.card),
          null
        )
        copy.setOpen(copy.get(node.key)!, node.open)
      }
    }
    level = level.flatMap((node) => node.kids ?? [])
  }
  return boxes(copy, new LayoutState().apply(copy.takePatch()))
}

describe('the places of the nodes', () => {
  it.each([3, 11, 42, 777])('small changes give the same picture as a fresh start (%i)', (seed) => {
    const random = randomFrom(seed)
    const store = new TreeStore(words)
    const layout = new LayoutState()
    let count = 1
    store.setChildren('', [card('0', null)], null)
    for (let round = 0; round < 250; round++) {
      const nodes = [...store.nodes.values()]
      const node = nodes[random(nodes.length)]
      const act = random(10)
      if (act < 5) {
        const steps = random(4) === 0
        const fresh = Array.from({ length: 1 + random(5) }, (_, i) =>
          card(String(count++).padStart(5, '0'), node.key, {
            rel: steps ? 'step' : 'part',
            step: steps ? i + 1 : null,
            name: 'x'.repeat(1 + random(30))
          })
        )
        store.setChildren(node.key, fresh, null)
        store.setOpen(node, true)
      } else if (act < 8) {
        store.setOpen(node, !node.open && node.kids !== null)
      } else if (node.parent && node.parent.kids) {
        const other = nodes[random(nodes.length)]
        // A move as the engine reports it: the branch turns up in the children of its new parent.
        store.setChildren(
          other.key,
          [...(other.kids ?? []).map((kid) => kid.card), { ...node.card, parent: other.key }],
          null
        )
      }
      const answer = layout.apply(store.takePatch())
      if (round % 10 === 0) {
        expect(boxes(store, answer)).toEqual(afresh(store))
      }
    }
    const answer = layout.apply(store.takePatch())
    for (let b = 0; b + 1 < answer.bands.length; b++) {
      for (let i = answer.bands[b] + 1; i < answer.bands[b + 1]; i++) {
        // The drawing halves its way through a band, so a band out of order would lose nodes.
        expect(answer.y[answer.order[i]]).toBeGreaterThanOrEqual(answer.y[answer.order[i - 1]])
      }
    }
    const placed = [...answer.order].map((handle) => ({
      left: answer.x[handle],
      right: answer.x[handle] + store.byHandle[handle]!.width,
      top: answer.y[handle] - NODE_H / 2,
      bottom: answer.y[handle] + NODE_H / 2
    }))
    for (const [i, a] of placed.entries()) {
      for (const b of placed.slice(i + 1)) {
        const apart =
          a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
        expect(apart).toBe(true)
      }
    }
  })
})
