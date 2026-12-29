import type { KnowledgeRel } from '../shared/knowledge/knowledge-types.ts'
import type { Row, Store } from './store.ts'

export const MAIN = 0
export const OWNER = 'owner'

export type NodeRow = {
  id: number
  uid: string
  name: string
  kind: string
  by: string
  changedAt: number
  n: number
  private: boolean
  state: 'live' | 'merged' | 'retired'
  mergedInto: number | null
}
export type Place = {
  parent: number
  rel: KnowledgeRel
  ord: string
  waiting: boolean
  hand?: boolean
  n: number
}
export type StructureRow = {
  id: number
  uid: string
  owner: string
  kind: 'main' | 'changes' | 'blank'
  name: string
  seenN: number
  places: Map<number, Place>
}
export type Grant = { who: string; node: number; right: number }

/** What is true now, held in memory; the file stays the only truth and refills this at start. */
export class Memory {
  readonly nodes = new Map<number, NodeRow>()
  readonly byUid = new Map<string, number>()
  readonly structures = new Map<number, StructureRow>()
  grants: Grant[] = []
  /** Rises with every change of a place, a right or a node's state: the views built before it are stale. */
  shape = 0

  constructor(store: Store) {
    for (const row of store.all('select * from node')) {
      this.setNode(toNode(row))
    }
    for (const row of store.all('select * from structure')) {
      this.structures.set(row.id, {
        id: row.id,
        uid: row.uid,
        owner: row.owner,
        kind: row.kind,
        name: row.name,
        seenN: row.seen_n,
        places: new Map()
      })
    }
    for (const row of store.all('select * from place where until_n is null')) {
      this.structures.get(row.structure)?.places.set(row.node, toPlace(row))
    }
    this.grants = store
      .all('select who, node, right from access where until_n is null')
      .map((row) => ({ who: row.who, node: row.node, right: row.right }))
  }

  setNode(node: NodeRow): void {
    this.nodes.set(node.id, node)
    this.byUid.set(node.uid, node.id)
  }

  structure(uid: string): StructureRow | undefined {
    for (const structure of this.structures.values()) {
      if (structure.uid === uid) {
        return structure
      }
    }
    return undefined
  }

  get main(): StructureRow {
    return this.structures.get(MAIN)!
  }

  /** The living node a stored parent stands for: merged goes to the survivor, retired to what is above it. */
  living(places: Map<number, Place>, parent: number): number {
    let at = parent
    for (let guard = 0; at !== 0 && guard < 10_000; guard++) {
      const node = this.nodes.get(at)
      if (!node || node.state === 'live') {
        return node ? at : 0
      }
      at =
        node.state === 'merged'
          ? (node.mergedInto ?? 0)
          : ((places.get(at) ?? this.main.places.get(at))?.parent ?? 0)
    }
    return 0
  }

  /** Rights go down Main only; a private node lets nothing through from above. */
  right(who: string, node: number): number {
    if (who === OWNER) {
      return 3
    }
    let best = 0
    let open = true
    for (let at = node, guard = 0; at !== 0 && guard < 10_000; guard++) {
      if (open) {
        for (const grant of this.grants) {
          if (grant.node === at && grant.who === who && grant.right > best) {
            best = grant.right
          }
        }
      }
      if (this.nodes.get(at)?.private) {
        open = false
      }
      const place = this.main.places.get(at)
      at = place ? this.living(this.main.places, place.parent) : 0
    }
    return best
  }
}

export function toNode(row: Row): NodeRow {
  return {
    id: row.id,
    uid: row.uid,
    name: row.name,
    kind: row.kind,
    by: row.by,
    changedAt: row.changed_at,
    n: row.n,
    private: row.private === 1,
    state: row.state,
    mergedInto: row.merged_into
  }
}

export function toPlace(row: Row): Place {
  return {
    parent: row.parent,
    rel: row.rel,
    ord: row.ord,
    waiting: row.waiting === 1,
    hand: row.hand === 1,
    n: row.from_n
  }
}
