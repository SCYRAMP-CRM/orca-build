import type { Memory, Place, StructureRow } from './memory.ts'
import { OWNER } from './memory.ts'

type Spot = { parent: number; rel: Place['rel']; ord: string }

/** One structure as one person sees it: only their nodes, each in exactly one spot or not placed yet. */
export class View {
  readonly spots = new Map<number, Spot>()
  readonly kids = new Map<number, number[]>()
  readonly below = new Map<number, number>()
  readonly unplaced = new Set<number>()
  /** Something hung in a ring and was lifted out; such a view is built again instead of patched. */
  private lifted = false
  readonly structure: StructureRow
  readonly who: string
  private readonly places: Map<number, Place>
  private readonly seen: Set<number> | null

  constructor(memory: Memory, structure: StructureRow, who: string, places = structure.places) {
    this.structure = structure
    this.who = who
    this.places = places
    this.seen = who === OWNER ? null : visibleTo(memory, who)
    for (const node of memory.nodes.values()) {
      if (node.state === 'live' && (this.seen === null || this.seen.has(node.id))) {
        const spot = this.spotOf(memory, node.id)
        if (spot) {
          this.put(node.id, spot)
        } else if (structure.kind === 'blank') {
          this.unplaced.add(node.id)
        }
      }
    }
    for (const list of this.kids.values()) {
      this.sort(list)
    }
    this.count(memory)
  }

  private sees(id: number): boolean {
    return id !== 0 && (this.seen === null || this.seen.has(id))
  }

  private spotOf(memory: Memory, id: number): Spot | null {
    const { kind } = this.structure
    const main = kind === 'main' ? this.places : memory.main.places
    const own = kind === 'main' ? undefined : this.places.get(id)
    const given = main.get(id)
    let place = own ?? (kind === 'blank' ? undefined : given)
    if (!place) {
      return null
    }
    let parent = memory.living(own ? this.places : main, place.parent)
    if (own && place.parent !== 0 && !this.sees(parent) && given) {
      place = given
      parent = memory.living(main, given.parent)
    }
    return { parent: this.sees(parent) ? parent : 0, rel: place.rel, ord: place.ord }
  }

  /** One node got another place: only it and the counts above it change. False: build it again. */
  patch(memory: Memory, id: number): boolean {
    if (this.lifted || this.seen !== null) {
      return false
    }
    const lives = memory.nodes.get(id)?.state === 'live'
    const next = lives ? this.spotOf(memory, id) : null
    const old = this.spots.get(id)
    const size = 1 + (this.below.get(id) ?? 0)
    if (next && next.parent !== 0 && (next.parent === id || this.under(next.parent, id))) {
      return false
    }
    if (old) {
      const list = this.kids.get(old.parent)!
      list.splice(list.indexOf(id), 1)
      this.grow(old.parent, -size)
      this.spots.delete(id)
    }
    this.unplaced.delete(id)
    if (next) {
      if (next.parent !== 0 && !this.spots.has(next.parent)) {
        return false
      }
      this.spots.set(id, next)
      const list = this.kids.get(next.parent)
      if (list) {
        list.splice(this.slot(list, id, next.ord), 0, id)
      } else {
        this.kids.set(next.parent, [id])
      }
      this.grow(next.parent, size)
      return true
    }
    if (lives && this.structure.kind === 'blank') {
      this.unplaced.add(id)
    }
    return (this.kids.get(id) ?? []).length === 0
  }

  private slot(list: number[], id: number, ord: string): number {
    let low = 0
    let high = list.length
    while (low < high) {
      const middle = (low + high) >> 1
      const other = this.spots.get(list[middle]!)!.ord
      if (other < ord || (other === ord && list[middle]! < id)) {
        low = middle + 1
      } else {
        high = middle
      }
    }
    return low
  }

  private grow(from: number, by: number): void {
    for (let at = from; ; at = this.spots.get(at)?.parent ?? 0) {
      this.below.set(at, (this.below.get(at) ?? 0) + by)
      if (at === 0) {
        return
      }
    }
  }

  private put(id: number, spot: Spot): void {
    this.spots.set(id, spot)
    const list = this.kids.get(spot.parent)
    if (list) {
      list.push(id)
    } else {
      this.kids.set(spot.parent, [id])
    }
  }

  sort(list: number[]): void {
    list.sort((a, b) => {
      const x = this.spots.get(a)!.ord
      const y = this.spots.get(b)!.ord
      return x < y ? -1 : x > y ? 1 : a - b
    })
  }

  /** Counts from the leaves up; a node whose parent is gone or that hangs in a ring comes to the start. */
  private count(memory: Memory): void {
    const order: number[] = []
    const reached = new Set<number>()
    const walk = (from: number): void => {
      const stack = [from]
      while (stack.length > 0) {
        const id = stack.pop()!
        if (id !== 0) {
          reached.add(id)
          order.push(id)
        }
        for (const kid of this.kids.get(id) ?? []) {
          stack.push(kid)
        }
      }
    }
    walk(0)
    if (order.length < this.spots.size) {
      for (const id of this.spots.keys()) {
        if (!reached.has(id) && memory.nodes.has(id)) {
          this.lift(id)
          walk(id)
        }
      }
    }
    for (let i = order.length - 1; i >= 0; i--) {
      const id = order[i]!
      const parent = this.spots.get(id)!.parent
      this.below.set(parent, (this.below.get(parent) ?? 0) + 1 + (this.below.get(id) ?? 0))
    }
  }

  private lift(id: number): void {
    this.lifted = true
    const spot = this.spots.get(id)!
    const old = this.kids.get(spot.parent)
    old?.splice(old.indexOf(id), 1)
    this.put(id, { ...spot, parent: 0 })
  }

  path(id: number): number[] {
    const out: number[] = []
    for (let at = id; at !== 0; at = this.spots.get(at)?.parent ?? 0) {
      out.unshift(at)
    }
    return out
  }

  under(id: number, top: number): boolean {
    for (let at = id; at !== 0; at = this.spots.get(at)?.parent ?? 0) {
      if (at === top) {
        return true
      }
    }
    return false
  }

  branch(top: number): number[] {
    const out: number[] = []
    const stack = [top]
    while (stack.length > 0) {
      const id = stack.pop()!
      out.push(id)
      stack.push(...(this.kids.get(id) ?? []))
    }
    return out
  }
}

/** Everything a person may see: from each grant down Main, stopping at private nodes. */
export function visibleTo(memory: Memory, who: string): Set<number> {
  const seen = new Set<number>()
  const starts = memory.grants.filter((grant) => grant.who === who).map((grant) => grant.node)
  if (starts.length === 0) {
    return seen
  }
  const kids = new Map<number, number[]>()
  for (const [id, place] of memory.main.places) {
    const parent = memory.living(memory.main.places, place.parent)
    const list = kids.get(parent)
    if (list) {
      list.push(id)
    } else {
      kids.set(parent, [id])
    }
  }
  const stack = [...starts]
  const granted = new Set(starts)
  while (stack.length > 0) {
    const id = stack.pop()!
    if (seen.has(id)) {
      continue
    }
    seen.add(id)
    for (const kid of kids.get(id) ?? []) {
      if (!memory.nodes.get(kid)?.private || granted.has(kid)) {
        stack.push(kid)
      }
    }
  }
  for (const id of seen) {
    if (memory.nodes.get(id)?.state !== 'live') {
      seen.delete(id)
    }
  }
  return seen
}

/** The most used views are kept; any change of shape makes them stale. */
export class Views {
  private readonly kept = new Map<string, { shape: number; view: View }>()
  private readonly memory: Memory
  constructor(memory: Memory) {
    this.memory = memory
  }

  /** After one place changed: views that can be patched are, the others are built again when asked for. */
  placed(structure: StructureRow, node: number): void {
    // What hangs below a joined or retired node is found through it, so more than one node moved.
    if (this.memory.nodes.get(node)?.state !== 'live') {
      this.kept.clear()
      return
    }
    for (const [key, { shape, view }] of this.kept) {
      const touches = structure.kind === 'main' || view.structure.id === structure.id
      if (touches && !(shape === this.memory.shape && view.patch(this.memory, node))) {
        this.kept.delete(key)
      }
    }
  }

  get(structure: StructureRow, who: string): View {
    const key = `${structure.id} ${who}`
    const found = this.kept.get(key)
    if (found && found.shape === this.memory.shape) {
      return found.view
    }
    const view = new View(this.memory, structure, who)
    this.kept.delete(key)
    this.kept.set(key, { shape: this.memory.shape, view })
    if (this.kept.size > 40) {
      this.kept.delete(this.kept.keys().next().value!)
    }
    return view
  }
}
