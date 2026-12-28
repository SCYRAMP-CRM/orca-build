import type { CrmNote } from './web-notes-client'

// The copy of the notebook kept on this device. It belongs to one signed-in CRM person; it holds note text and
// order only. No password, token or cookie is ever put in it.

/** What the CRM held for a note the last time this device looked. */
export type RemoteBase = { title: string; content: string; updatedAt: string }

export type CopyNote = CrmNote & {
  /** Null while the note exists only on this device (created offline or kept as a copy after a conflict). */
  remote: RemoteBase | null
  /** Counts local writes of this note; two tabs use it to notice that the other one wrote first. */
  rev: number
}

export type CopyMeta = {
  scope: string
  userId: string
  /** Note ids in the order shown. */
  order: string[]
  selectedId: string | null
  /** Milliseconds since the epoch of the last successful look at the CRM; 0 when never. */
  checkedAt: number
  /** Things to tell the person once (conflicts kept as copies). */
  notices: string[]
  nextSeq: number
}

export type OutboxOp =
  | { seq: number; kind: 'create'; id: string; title: string; content: string; startedAt?: number }
  | { seq: number; kind: 'update'; id: string; title: string; content: string }
  | { seq: number; kind: 'remove'; id: string }
  | { seq: number; kind: 'reorder'; ids: string[] }

/** Which copy is current on this device and which identity hint it was made under. */
export type CopyPointer = { scope: string; hint: string; address: string }

export type CopySlice = {
  meta: CopyMeta | null
  notes: Map<string, CopyNote>
  outbox: OutboxOp[]
}

export type CopyWrite = {
  meta?: CopyMeta
  putNotes?: readonly CopyNote[]
  deleteNotes?: readonly string[]
  putOps?: readonly OutboxOp[]
  deleteOps?: readonly number[]
}

export type CopyDb = {
  /** False for the in-memory stand-in used when the browser refuses storage. */
  readonly persistent: boolean
  readPointer(): Promise<CopyPointer | null>
  writePointer(pointer: CopyPointer | null): Promise<void>
  readAll(scope: string): Promise<CopySlice>
  /**
   * One atomic read-modify-write of a copy. `fn` runs synchronously on what was read (the notes named in
   * `want`, or all of them) and returns the writes to apply with it.
   */
  mutate<T>(
    scope: string,
    want: { notes: readonly string[] | 'all' },
    fn: (slice: CopySlice) => { out: T; write?: CopyWrite }
  ): Promise<T>
  removeScope(scope: string): Promise<void>
  /** Drops every copy on this device. */
  removeEverything(): Promise<void>
  close(): void
}

export const CHECK_EVERY_MS = 5 * 60_000
/** Notes asked of the CRM per page (its own limit is 200), and the most pages one look reads. */
export const NOTES_PAGE_SIZE = 100
export const NOTES_MAX_PAGES = 20

/** Ids of notes made on this device and not yet given an id by the CRM start with this. */
export const LOCAL_ID_PREFIX = 'local-'
