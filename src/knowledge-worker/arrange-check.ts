import type { Spot } from './outline.ts'

export type Move = { id: string; parent: string; fromCrowded: boolean }
export type NewGroup = { key: string; name: string; parent: string; fromCrowded: boolean }
export type Limits = {
  /** How many nodes that already have a settled place may move in one night. */
  movesOfSettled: number
  settled: (id: string) => boolean
  /** Moved a short while ago: it stays, so nobody searches for it again next week. */
  resting: (id: string) => boolean
}

/**
 * What a model proposed is only a wish. This decides in plain code what may happen: nothing a person placed, no loop, no group with a
 * single child, no group left empty, no node moved twice in a few weeks, few moves of what is already settled.
 */
export function checkMoves(
  spots: Map<string, Spot>,
  wish: { moves: Move[]; groups: NewGroup[]; renames: { id: string; name: string }[] },
  limits: Limits
): {
  moves: Move[]
  groups: NewGroup[]
  renames: { id: string; name: string }[]
  dropped: string[]
} {
  const dropped: string[] = []
  const parent = new Map<string, string | null>(
    [...spots.values()].map((spot) => [spot.id, spot.parent])
  )
  for (const group of wish.groups) {
    parent.set(group.key, group.parent)
  }
  const isBelow = (id: string, above: string): boolean => {
    for (let at: string | null | undefined = id, i = 0; at && i < 60; at = parent.get(at), i += 1) {
      if (at === above) {
        return true
      }
    }
    return false
  }
  let moves: Move[] = []
  const settledMoves: string[] = []
  // A later move of the same node wins: grouping a group again gives the final place.
  const last = new Map(wish.moves.map((move) => [move.id, move]))
  for (const move of last.values()) {
    const spot = spots.get(move.id)
    const no = (why: string): void => void dropped.push(`${move.id}: ${why}`)
    if (!spot || !parent.has(move.parent)) {
      no('not known')
    } else if (spot.parent === null) {
      no('the start stays the start')
    } else if (spot.byPerson) {
      no('placed by a person')
    } else if (spot.rel === 'step') {
      no('a step stays with its steps')
    } else if (spot.parent === move.parent) {
      no('is there already')
    } else if (isBelow(move.parent, move.id)) {
      no('would be below itself')
    } else if (!move.fromCrowded && limits.resting(move.id)) {
      no('moved a short while ago')
    } else if (
      !move.fromCrowded &&
      limits.settled(move.id) &&
      settledMoves.length >= limits.movesOfSettled
    ) {
      no('enough moves for one night')
    } else {
      if (limits.settled(move.id)) {
        settledMoves.push(move.id)
      }
      parent.set(move.id, move.parent)
      moves.push(move)
    }
  }
  const back = (move: Move): void => void parent.set(move.id, spots.get(move.id)?.parent ?? null)
  const count = (): Map<string, number> => {
    const children = new Map<string, number>()
    for (const above of parent.values()) {
      if (above) {
        children.set(above, (children.get(above) ?? 0) + 1)
      }
    }
    return children
  }
  let groups = [...wish.groups]
  // Taking one small group away can leave another one small: repeat until nothing changes.
  for (let changed = true; changed;) {
    changed = false
    const children = count()
    const small = groups.find((group) => (children.get(group.key) ?? 0) < 2)
    if (small) {
      const target = parent.get(small.key) ?? null
      for (const move of moves.filter((entry) => entry.parent === small.key)) {
        if (target && spots.get(move.id)?.parent !== target) {
          move.parent = target
          parent.set(move.id, target)
        } else {
          back(move)
          moves = moves.filter((entry) => entry !== move)
        }
      }
      parent.delete(small.key)
      groups = groups.filter((group) => group !== small)
      dropped.push(`${small.name}: a group for a single node`)
      changed = true
      continue
    }
    const emptied = [...spots.values()].find(
      (spot) =>
        spot.kind === 'group' &&
        spot.children >= 2 &&
        (children.get(spot.id) ?? 0) < 2 &&
        parent.has(spot.id)
    )
    const lost = emptied && moves.filter((move) => spots.get(move.id)?.parent === emptied.id)
    if (emptied && lost && lost.length > 0) {
      for (const move of lost) {
        back(move)
        dropped.push(`${move.id}: would leave ${emptied.name} empty`)
      }
      moves = moves.filter((move) => !lost.includes(move))
      changed = true
    }
  }
  const renames = wish.renames.filter(
    (entry) => spots.has(entry.id) && !spots.get(entry.id)!.byPerson
  )
  return { moves, groups, renames, dropped }
}
