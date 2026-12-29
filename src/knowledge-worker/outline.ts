import type { Engine, Loose } from './types.ts'

export type Spot = {
  id: string
  name: string
  kind: string
  parent: string | null
  children: number
  depth: number
  byPerson: boolean
  rel: 'part' | 'step'
}

/** Main as the worker sees it, from the start down, every node once. */
export async function readMain(engine: Engine): Promise<Map<string, Spot>> {
  const spots = new Map<string, Spot>()
  let level: (string | null)[] = [null]
  for (let depth = 0; level.length > 0 && depth < 40; depth += 1) {
    const next: string[] = []
    for (const node of level) {
      let after: string | null = null
      do {
        const page: { cards: Loose[]; next: string | null } = await engine.call('tree.open', {
          structure: 'main',
          node,
          depth: 1,
          limit: 200,
          ...(after ? { after } : {})
        })
        for (const card of page.cards) {
          if (card.id === node || spots.has(card.id)) {
            continue
          }
          spots.set(card.id, {
            id: card.id,
            name: card.name,
            kind: card.kind,
            parent: card.parent,
            children: card.children,
            depth,
            byPerson: card.byPerson === true,
            rel: card.rel
          })
          if (card.children > 0) {
            next.push(card.id)
          }
        }
        after = page.next
      } while (after)
    }
    level = next
  }
  return spots
}

export function pathOf(spots: Map<string, Spot>, id: string): string {
  const names: string[] = []
  for (
    let at = spots.get(id), i = 0;
    at && i < 40;
    at = at.parent ? spots.get(at.parent) : undefined, i += 1
  ) {
    names.unshift(at.name)
  }
  return names.join(' > ')
}

const words = (text: string): string[] => [
  ...new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])
]

/** Finds the nodes a text may speak of by the rare words of their names, so a model is shown a short list and not the whole tree. */
export class NameIndex {
  private readonly byWord = new Map<string, string[]>()
  private readonly spots: Map<string, Spot>

  constructor(spots: Map<string, Spot>) {
    this.spots = spots
    for (const spot of spots.values()) {
      for (const word of words(spot.name)) {
        this.byWord.set(word, [...(this.byWord.get(word) ?? []), spot.id])
      }
    }
  }

  near(text: string, limit: number): string[] {
    const score = new Map<string, number>()
    for (const word of words(text)) {
      const ids = this.byWord.get(word)
      if (ids && ids.length <= 25) {
        for (const id of ids) {
          score.set(id, (score.get(id) ?? 0) + 1 / ids.length)
        }
      }
    }
    return [...score]
      .map(
        ([id, points]) => [id, points / Math.sqrt(words(this.spots.get(id)!.name).length)] as const
      )
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([id]) => id)
  }
}

/** The branches worth showing in every question: groups and what stands near the start, not the hundreds of single projects. */
export function mainBranches(spots: Map<string, Spot>, limit: number): string[] {
  return [...spots.values()]
    .filter(
      (spot) =>
        spot.rel !== 'step' &&
        (spot.depth <= 1 || spot.children > 0 || (spot.depth === 2 && spot.kind !== 'person'))
    )
    .filter((spot) => {
      const parent = spot.parent ? spots.get(spot.parent) : undefined
      return spot.children > 0 || !parent || parent.children <= 25
    })
    .sort((a, b) => a.depth - b.depth)
    .slice(0, limit)
    .map((spot) => spot.id)
}
