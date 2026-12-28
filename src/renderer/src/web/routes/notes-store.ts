import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import { applyWrite, orderedNotes } from './notes-copy-logic'
import { COPY_OTHER_WINDOW, copyOf, guardWrites } from './notes-tabs-merge'
import { diffOutbox, queueCreate, type Queue } from './notes-outbox'
import type { CopyDb, CopyNote, CopySlice, CopyWrite, OutboxOp } from './notes-copy-types'
import type { NotesFailureKind } from './web-notes-client'

/** What the person sees about saving: plain words, one state for the whole notebook. */
export type SaveState = {
  state: 'saved' | 'waiting' | 'failed'
  /** Why it is not saved yet (no connection, signed out, refused). */
  reason: string | null
  /** How many changes are waiting. */
  pending: number
}

export type NotesView =
  | { kind: 'loading' }
  | { kind: 'failed'; failure: NotesFailureKind }
  | {
      kind: 'ready'
      userId: string
      notes: CopyNote[]
      selectedId: string | null
      /** A quiet check of the CRM is running. */
      checking: boolean
      checkedAt: number
      /** Why the last check did not work, when the copy on this device is what is shown. */
      checkError: NotesFailureKind | null
      save: SaveState
      /** More notes exist in the CRM than are shown. */
      more: { remaining: number | null } | null
      /** Things to tell the person once. */
      notices: string[]
    }

type Saved = { notes: Map<string, CopyNote>; ops: Map<number, unknown>; meta: unknown }
/** A note typed in this recently is "being typed": a check leaves it alone. */
export const TYPING_MS = 3000
const EMPTY_SAVED = (): Saved => ({ notes: new Map(), ops: new Map(), meta: null })

/**
 * The notebook held on this device: every change lands here first, in memory and (a moment later) in the copy,
 * and joins the waiting list. Sending to the CRM is the engine's job; this class never talks to the network.
 */
export class NotesStore {
  protected view: NotesView = { kind: 'loading' }
  protected readonly listeners = new Set<(view: NotesView) => void>()
  protected db: CopyDb | null = null
  protected slice: CopySlice | null = null
  protected scope: string | null = null
  protected checking = false
  protected checkError: NotesFailureKind | null = null
  /** Why the notes are not shown although a copy exists (signed out, or notes are off here). */
  protected hidden: NotesFailureKind | null = null
  protected persistChain: Promise<unknown> = Promise.resolve()
  protected persistTimer: ReturnType<typeof setTimeout> | null = null
  protected inFlight = new Set<number>()
  protected failures = new Map<number, string>()
  /** Set while sending is stopped for a reason that is not about one change (no connection, signed out). */
  protected stopReason: { kind: 'retry' | 'signed-out'; reason: string } | null = null
  protected held: ReadonlySet<string> = new Set()
  protected saved: Saved = EMPTY_SAVED()
  protected pointerScope: string | null = null
  /** Set when the CRM holds more notes than are loaded here (`remaining` is null when it did not say how many). */
  protected more: { remaining: number | null } | null = null
  /** When each note was last typed in: a check leaves a note alone for a few seconds after that. */
  protected lastEdit = new Map<string, number>()
  protected lastSeq = 0
  /** Makes the numbers of calls made by two tabs differ even in the same millisecond. */
  private readonly salt = Math.floor(Math.random() * 500)

  constructor(
    protected readonly now: () => number,
    protected readonly persistDelayMs: number,
    protected readonly typingMs = TYPING_MS
  ) {}

  getView(): NotesView {
    return this.view
  }

  subscribe(listener: (view: NotesView) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  protected emit(next?: NotesView): void {
    this.view = next ?? this.buildView()
    for (const listener of this.listeners) {
      listener(this.view)
    }
  }

  protected saveState(): SaveState {
    const pending = this.slice?.outbox.length ?? 0
    const failed = [...this.failures.values()][0] ?? null
    if (failed) {
      return { state: 'failed', reason: failed, pending }
    }
    if (this.stopReason?.kind === 'signed-out') {
      return { state: 'failed', reason: this.stopReason.reason, pending }
    }
    return pending > 0
      ? { state: 'waiting', reason: this.stopReason?.reason ?? null, pending }
      : { state: 'saved', reason: null, pending: 0 }
  }

  protected buildView(): NotesView {
    const slice = this.slice
    if (this.hidden) {
      return { kind: 'failed', failure: this.hidden }
    }
    if (!slice?.meta) {
      return this.view.kind === 'ready' ? { kind: 'loading' } : this.view
    }
    return {
      kind: 'ready',
      userId: slice.meta.userId,
      notes: orderedNotes(slice),
      selectedId: slice.meta.selectedId,
      checking: this.checking,
      checkedAt: slice.meta.checkedAt,
      checkError: this.checkError,
      save: this.saveState(),
      more: this.more,
      notices: slice.meta.notices
    }
  }

  /** Notes the check leaves alone: held by the screen, or typed in a moment ago. */
  protected holdSet(): Set<string> {
    const ids = new Set(this.held)
    for (const [id, at] of this.lastEdit) {
      if (this.now() - at < this.typingMs) {
        ids.add(id)
      }
    }
    return ids
  }

  protected seqBase(): number {
    return Math.max(this.now() * 1000 + this.salt, this.lastSeq + 1)
  }

  /** Called after something was written to the copy (the engine tells the other tabs). */
  protected afterWrite(): void {}

  // ---- keeping the copy on this device -------------------------------------------------------

  /** Writes what changed since the last write: by notes, waiting changes and the list's order. */
  persist(delayMs = this.persistDelayMs): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer)
    }
    this.persistTimer = setTimeout(() => void this.persistNow(), delayMs)
  }

  async persistNow(): Promise<void> {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer)
      this.persistTimer = null
    }
    this.persistChain = this.persistChain.then(() => this.writeChanges()).catch(() => {})
    await this.persistChain
  }

  protected async writeChanges(): Promise<void> {
    const slice = this.slice
    const scope = this.scope
    const db = this.db
    if (!slice?.meta || !scope || !db) {
      return
    }
    const wanted = [...slice.notes.values()].filter(
      (note) => this.saved.notes.get(note.id) !== note
    )
    const deleteNotes = [...this.saved.notes.keys()].filter((id) => !slice.notes.has(id))
    const ops = diffOutbox([...this.saved.ops.values()] as typeof slice.outbox, slice.outbox)
    const meta = this.saved.meta === slice.meta ? undefined : slice.meta
    if (
      !wanted.length &&
      !deleteNotes.length &&
      !ops.putOps.length &&
      !ops.deleteOps.length &&
      !meta
    ) {
      return
    }
    const touched = [...wanted.map((note) => note.id), ...deleteNotes]
    const rejected = await db.mutate(scope, { notes: touched }, (there) => {
      const { put, refused } = guardWrites(wanted, there.notes, this.saved.notes)
      const refusedIds = new Set(refused.map((note) => note.id))
      // The words of a refused note are kept apart, so no call may still carry them to the CRM.
      const mine = [...slice.outbox, ...(this.saved.ops.values() as Iterable<OutboxOp>)]
      const staleOps = mine.filter(
        (op) =>
          op.kind !== 'reorder' &&
          op.kind !== 'remove' &&
          refusedIds.has(op.id) &&
          !this.inFlight.has(op.seq)
      )
      const stale = new Set(staleOps.map((op) => op.seq))
      const merged =
        meta && there.meta
          ? { ...meta, checkedAt: Math.max(meta.checkedAt, there.meta.checkedAt) }
          : meta
      return {
        out: { refused, stale: [...stale] },
        write: {
          putNotes: put,
          deleteNotes,
          meta: merged,
          putOps: ops.putOps.filter((op) => !stale.has(op.seq)),
          deleteOps: [...ops.deleteOps, ...stale]
        }
      }
    })
    this.saved = {
      notes: new Map(slice.notes),
      ops: new Map(slice.outbox.map((op) => [op.seq, op])),
      meta: slice.meta
    }
    if (this.pointerScope !== scope) {
      this.pointerScope = scope
      await this.writePointer(scope)
    }
    if (rejected.refused.length > 0) {
      await this.keepRefused(rejected.refused, rejected.stale)
    }
    this.afterWrite()
  }

  /**
   * Another tab changed these notes' text since this tab last saw them: theirs stands in the copy, and this
   * tab's text is kept as a separate note, so neither tab's words are lost.
   */
  private async keepRefused(refused: readonly CopyNote[], stale: readonly number[]): Promise<void> {
    const slice = this.slice
    if (!slice?.meta) {
      return
    }
    const notes = new Map(slice.notes)
    for (const note of refused) {
      notes.delete(note.id)
      this.saved.notes.delete(note.id)
    }
    const gone = new Set(stale)
    this.slice = { ...slice, notes, outbox: slice.outbox.filter((op) => !gone.has(op.seq)) }
    for (const seq of gone) {
      this.saved.ops.delete(seq)
    }
    const copies = refused.map((note) => copyOf(note, this.newLocalId(), COPY_OTHER_WINDOW))
    for (const copy of copies) {
      this.change({ putNotes: [copy] }, (q) => queueCreate(q, copy))
    }
    const meta = this.slice.meta
    if (meta) {
      this.change({
        meta: {
          ...meta,
          notices: [
            ...meta.notices,
            'Another window changed the same note. Your text from this window is kept in a separate note.'
          ]
        }
      })
    }
    this.saved.notes.clear()
    await this.reloadFromDb(false)
    this.persist()
  }

  protected newLocalId(): string {
    return createNonSecureContextUuid()
  }

  /** Takes in what another tab wrote to the copy, keeping what this tab has not written yet. */
  async reloadFromDb(flushFirst = true): Promise<void> {
    const mem = this.slice
    if (!this.db || !this.scope || !mem?.meta) {
      return
    }
    if (flushFirst) {
      await this.persistNow()
    }
    const fresh = await this.db.readAll(this.scope)
    const current = this.slice
    if (!fresh.meta || !current?.meta) {
      return
    }
    const notes = new Map(fresh.notes)
    for (const [id, note] of current.notes) {
      if (this.saved.notes.get(id) !== note) {
        notes.set(id, note)
      }
    }
    for (const id of this.saved.notes.keys()) {
      if (!current.notes.has(id)) {
        notes.delete(id)
      }
    }
    const mine = current.outbox.filter((op) => !this.saved.ops.has(op.seq))
    const dropped = new Set(
      [...this.saved.ops.keys()].filter((seq) => !current.outbox.some((op) => op.seq === seq))
    )
    const outbox = [...fresh.outbox.filter((op) => !dropped.has(op.seq)), ...mine].sort(
      (a, b) => a.seq - b.seq
    )
    const meta = this.saved.meta === current.meta ? fresh.meta : current.meta
    this.slice = { meta, notes, outbox }
    this.saved = {
      notes: new Map(fresh.notes),
      ops: new Map(fresh.outbox.map((op) => [op.seq, op])),
      meta: fresh.meta
    }
    this.emit()
  }

  protected async writePointer(_scope: string): Promise<void> {}

  // ---- changes made on this device ------------------------------------------------------------

  protected change(write: CopyWrite, queue?: (q: Queue) => Queue): void {
    const slice = this.slice
    if (!slice?.meta) {
      return
    }
    const withNotes = applyWrite(slice, write)
    const meta = withNotes.meta as NonNullable<CopySlice['meta']>
    let next = withNotes
    if (queue) {
      const q = queue({ outbox: withNotes.outbox, nextSeq: this.seqBase() })
      this.lastSeq = q.nextSeq - 1
      next = { ...withNotes, meta, outbox: q.outbox }
    }
    this.slice = next
    this.emit()
  }

  protected resetSaved(slice: CopySlice | null): void {
    this.saved = slice
      ? {
          notes: new Map(slice.notes),
          ops: new Map(slice.outbox.map((op) => [op.seq, op])),
          meta: slice.meta
        }
      : EMPTY_SAVED()
  }
}
