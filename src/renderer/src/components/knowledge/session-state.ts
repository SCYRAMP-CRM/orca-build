import {
  KnowledgeError,
  type Answer,
  type Card,
  type Check,
  type Compared,
  type KnowledgeProblem,
  type Ref,
  type Structure,
  type Version
} from './knowledge-types'

export type Panel =
  | { kind: 'node'; id: string }
  | { kind: 'answer'; q: string; about: string | null; answer: Answer | null }
  /** `fact`: it was typed as a fact of this node, so no new node is offered. */
  | { kind: 'add'; text: string; parent: string | null; check: Check | null; fact?: Ref }
  | { kind: 'versions' }
  | { kind: 'unplaced' }
/** The next node that is pressed says where this goes: the way without dragging. */
export type Placing =
  | { kind: 'move'; card: Card }
  | { kind: 'add'; text: string }
  | { kind: 'branch' }

export type SessionState = {
  status: 'loading' | 'ready' | 'problem'
  problem: KnowledgeProblem | null
  owner: boolean
  person: string
  structures: Structure[]
  structure: string
  differences: boolean
  /** An older version that is being looked at. */
  at: Version | null
  since: Compared | null
  selected: string | null
  lit: ReadonlySet<string>
  panel: Panel | null
  placing: Placing | null
  /** What was just done, with the way back. */
  done: { text: string; change: number | null; bad?: boolean } | null
  undoable: number
  empty: boolean
  /** Whether this person may add anywhere at all. */
  mayAdd: boolean
  /** Rises whenever the shown rows or their texts change. */
  rows: number
  /** Rises when the data of a node may have changed. */
  data: number
}

export type SessionTexts = {
  moved: (name: string, to: string) => string
  added: (name: string) => string
  undone: string
  loop: string
  failed: string
  wentBack: (moved: number) => string
  taken: (count: number) => string
}

export const BEFORE_START: SessionState = {
  status: 'loading',
  problem: null,
  owner: false,
  person: '',
  structures: [],
  structure: 'main',
  differences: false,
  at: null,
  since: null,
  selected: null,
  lit: new Set(),
  panel: null,
  placing: null,
  done: null,
  undoable: 0,
  empty: false,
  mayAdd: false,
  rows: 0,
  data: 0
}

const OPEN_KEY = 'orca.knowledge.open.v1'

/** The branches that were open in this structure when this browser last showed it. */
export function savedOpen(structure: string): string[] | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(`${OPEN_KEY}:${structure}`) ?? 'null')
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : null
  } catch {
    return null
  }
}

export function saveOpen(structure: string, open: readonly string[]): void {
  try {
    localStorage.setItem(`${OPEN_KEY}:${structure}`, JSON.stringify(open.slice(0, 200)))
  } catch {
    // Without storage the page starts with the first levels open.
  }
}

export function problemOf(error: unknown): KnowledgeProblem {
  return error instanceof KnowledgeError ? error.code : 'unreachable'
}
