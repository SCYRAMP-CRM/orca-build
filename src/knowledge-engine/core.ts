import { clean } from './clean.ts'
import { KnowledgeFault, badRequest, forbidden, notFound } from './fault.ts'
import { Memory, OWNER, type NodeRow, type StructureRow } from './memory.ts'
import { Spelling } from './spelling.ts'
import type { Store } from './store.ts'
import type { VectorIndex } from './vector-index.ts'
import { Views, type View } from './view.ts'

export const WORKER = 'ai'
export const VIEW = 1
export const ADD = 2
export const EDIT = 3

export type Caller = { who: string; how: 'screen' | 'worker' | 'bot' }
type Noted = { n: number; nodes: Set<number>; structures: Set<number> }
/** How many changes an open page may be behind before it has to load again. */
const REMEMBERED = 5000
type ChangeInfo = {
  what: string
  structure?: number
  title?: string
  why?: string
  undoOf?: number
}

/** What every part of the engine shares: the file, the memory over it, and one way to write. */
export class Core {
  readonly store: Store
  memory: Memory
  views: Views
  readonly vectors: VectorIndex
  readonly spelling = new Spelling()
  readonly folder: string
  readonly recent: Noted[] = []
  private writing: (Noted & { at: number }) | null = null
  private afterwards: (() => void)[] = []

  constructor(store: Store, vectors: VectorIndex, folder: string) {
    this.store = store
    this.vectors = vectors
    this.folder = folder
    this.memory = new Memory(store)
    this.views = new Views(this.memory)
    this.spelling.load(store)
  }

  /** Runs one write as one numbered change. If it fails the file and the memory are as before. */
  change<T>(caller: Caller, info: ChangeInfo, work: (n: number, at: number) => T): T {
    if (this.writing) {
      return work(this.writing.n, this.writing.at)
    }
    this.afterwards = []
    try {
      const out = this.store.write(() => {
        const at = Date.now()
        const n = this.store.run(
          'insert into change(at, who, how, structure, what, title, why, undo_of) values (?,?,?,?,?,?,?,?)',
          at,
          caller.who,
          caller.how,
          info.structure ?? null,
          info.what,
          info.title ? clean(info.title).slice(0, 300) : null,
          info.why ? clean(info.why) : null,
          info.undoOf ?? null
        )
        this.writing = { n, at, nodes: new Set(), structures: new Set() }
        return work(n, at)
      })
      this.remember()
      this.afterwards.forEach((run) => run())
      return out
    } catch (error) {
      this.memory = new Memory(this.store)
      this.views = new Views(this.memory)
      throw error
    } finally {
      this.writing = null
    }
  }

  /** One step of a longer write: if it fails, only this step is taken back. */
  attempt<T>(work: () => T): T {
    this.store.db.exec('savepoint step')
    const waiting = this.afterwards.length
    const written = this.store.written()
    try {
      const out = work()
      this.store.db.exec('release step')
      return out
    } catch (error) {
      const dirty = this.store.written() > written
      this.store.db.exec('rollback to step')
      this.store.db.exec('release step')
      this.afterwards.length = waiting
      if (dirty) {
        this.memory = new Memory(this.store)
        this.views = new Views(this.memory)
      }
      throw error
    }
  }

  /** For what the file cannot roll back: runs only once the change is safely written. */
  later(run: () => void): void {
    this.afterwards.push(run)
  }

  /** Open pages ask which nodes changed; every write says it here. */
  note(node: number, structure?: number): void {
    if (node !== 0) {
      this.writing?.nodes.add(node)
    }
    if (structure !== undefined) {
      this.writing?.structures.add(structure)
    }
  }

  private remember(): void {
    if (this.writing) {
      this.recent.push(this.writing)
      if (this.recent.length > REMEMBERED * 1.2) {
        this.recent.splice(0, this.recent.length - REMEMBERED)
      }
    }
  }

  lastChange(): number {
    return this.store.get('select max(n) n from change')?.n ?? 0
  }

  structure(caller: Caller, uid: unknown): StructureRow {
    const found = this.memory.structure(uid === undefined || uid === null ? 'main' : String(uid))
    if (!found || (found.kind !== 'main' && found.owner !== caller.who)) {
      throw notFound()
    }
    return found
  }

  view(caller: Caller, structure: StructureRow = this.memory.main): View {
    return this.views.get(structure, reader(caller))
  }

  /** The node if this person may do this much with it; a hidden node and a missing one look the same. */
  node(caller: Caller, uid: unknown, need = VIEW): NodeRow {
    const id = this.memory.byUid.get(String(uid))
    let node = id === undefined ? undefined : this.memory.nodes.get(id)
    while (node && node.state === 'merged' && node.mergedInto !== null) {
      node = this.memory.nodes.get(node.mergedInto)
    }
    const right = node ? this.memory.right(reader(caller), node.id) : 0
    if (!node || node.state !== 'live' || right < VIEW) {
      throw notFound()
    }
    if (right < need) {
      throw forbidden('You may look at this but not change it.')
    }
    return node
  }

  sees(caller: Caller, id: number | null): boolean {
    return id !== null && this.view(caller).spots.has(id)
  }

  text(value: unknown, name: string, max = 200_000): string {
    if (typeof value !== 'string') {
      throw badRequest(`${name} must be a text.`)
    }
    if (value.length > max) {
      throw badRequest(`${name} is too long.`)
    }
    return clean(value).trim()
  }

  ownerOnly(caller: Caller): void {
    if (caller.who !== OWNER) {
      throw forbidden()
    }
  }
}

/** The overnight worker reads everything on this PC, as the owner does. */
export const reader = (caller: Caller): string => (caller.who === WORKER ? OWNER : caller.who)

export { KnowledgeFault }
