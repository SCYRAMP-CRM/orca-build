import { fromRemote } from './notes-copy-logic'
import { renameInOutbox } from './notes-outbox'
import { classifySendError, sendOp, type SendOutcome } from './notes-send'
import { NotesChanges } from './notes-changes'
import type { NotesLock } from './notes-tabs'
import type { OutboxOp } from './notes-copy-types'
import type { CrmNote, NotesClient } from './web-notes-client'

/**
 * Sends the waiting changes to the CRM: one at a time in the order they were made, folded per note, retried
 * with growing waits when the CRM does not answer. Never replaces what the person has on this device.
 */
export abstract class NotesSender extends NotesChanges {
  private flushRun: Promise<void> | null = null
  private flushAgain = false
  protected sendTimer: ReturnType<typeof setTimeout> | null = null
  protected retryTimer: ReturnType<typeof setTimeout> | null = null
  private retries = 0
  protected disposed = false
  /** When each note was last sent: a note sent within the last minute is in an editing session already looked at. */
  protected noteSessions = new Map<string, number>()
  /** Notes written to the CRM since the last check began: a list read earlier must not replace them. */
  protected touched = new Set<string>()

  constructor(
    readonly api: NotesClient,
    now: () => number,
    persistDelayMs: number,
    private readonly sendDelayMs: number,
    private readonly retryDelaysMs: readonly number[],
    protected readonly lock: NotesLock,
    typingMs?: number
  ) {
    super(now, persistDelayMs, typingMs)
  }

  protected abstract ensureReady(): Promise<void>

  /** Looks at the CRM before the first change of an editing session goes out; says whether sending may go on. */
  protected abstract verifyBeforeSend(id: string): Promise<'ok' | 'retry' | 'signed-out'>

  /** Sends what waits after typing has been quiet for a moment. */
  override edit(id: string, fields: { title: string; content: string }): void {
    super.edit(id, fields)
    this.sendSoon(this.sendDelayMs)
  }

  override create(title: string): ReturnType<NotesChanges['create']> {
    const note = super.create(title)
    this.sendSoon(0)
    return note
  }

  override remove(id: string): void {
    super.remove(id)
    this.sendSoon(0)
  }

  override reorder(ids: readonly string[]): void {
    super.reorder(ids)
    this.sendSoon(0)
  }

  private sendSoon(ms: number): void {
    if (this.sendTimer) {
      clearTimeout(this.sendTimer)
    }
    this.sendTimer = setTimeout(() => void this.flush(), ms)
  }

  /** Sends every waiting change now (the note, Notes or the page is closing, or the Save button). */
  flush(): Promise<void> {
    if (this.sendTimer) {
      clearTimeout(this.sendTimer)
      this.sendTimer = null
    }
    if (this.flushRun) {
      this.flushAgain = true
      return this.flushRun
    }
    this.flushRun = this.runFlush().finally(() => {
      this.flushRun = null
      if (this.flushAgain) {
        this.flushAgain = false
        void this.flush()
      }
    })
    return this.flushRun
  }

  private mustRetry(): boolean {
    return this.stopReason?.kind === 'retry'
  }

  private async runFlush(): Promise<void> {
    await this.ensureReady()
    if (this.disposed) {
      return
    }
    await this.persistNow()
    if (this.retryTimer) {
      clearTimeout(this.retryTimer)
      this.retryTimer = null
    }
    this.stopReason = null
    // One tab at a time sends. A tab that waited for the lock finds what the other sent already gone.
    await this.lock(`orca-notes-send:${this.scope ?? ''}`, () => this.sendAll())
    this.emit()
    if (this.mustRetry() && !this.disposed) {
      const delays = this.retryDelaysMs
      const wait = delays[Math.min(this.retries++, delays.length - 1)] ?? 300_000
      this.retryTimer = setTimeout(() => void this.flush(), wait)
    }
  }

  private async sendAll(): Promise<void> {
    await this.reloadFromDb()
    this.foldWaiting()
    const created = new Map<string, string>()
    let stopped = false
    while (this.slice?.meta && !stopped && !this.disposed) {
      const op = this.slice.outbox.find((candidate) => !this.failures.has(candidate.seq))
      if (!op) {
        break
      }
      if (op.kind === 'update') {
        const lookedAt = this.slice.meta.checkedAt
        const answer = await this.verifyBeforeSend(op.id)
        if (answer !== 'ok') {
          this.stopReason =
            answer === 'signed-out'
              ? { kind: 'signed-out', reason: 'Sign in to the CRM again' }
              : { kind: 'retry', reason: 'The CRM did not answer' }
          stopped = true
          break
        }
        if (this.slice?.meta?.checkedAt !== lookedAt) {
          // A look just happened and may have kept this note's text apart: pick the next call afresh.
          continue
        }
      }
      const outcome = await this.send(op, created)
      stopped = await this.settle(op, outcome, created)
    }
    this.retries = stopped ? this.retries : 0
  }

  /** Several waiting updates of one note (made in two tabs) go as one call, the latest; likewise the order. */
  private foldWaiting(): void {
    const last = new Map<string, number>()
    let order = 0
    for (const op of this.slice?.outbox ?? []) {
      if (op.kind === 'update') {
        last.set(op.id, op.seq)
      } else if (op.kind === 'reorder') {
        order = op.seq
      }
    }
    const extra = (this.slice?.outbox ?? [])
      .filter((op) =>
        op.kind === 'update'
          ? last.get(op.id) !== op.seq
          : op.kind === 'reorder' && op.seq !== order
      )
      .map((op) => op.seq)
    if (extra.length > 0) {
      this.change({ deleteOps: extra })
    }
  }

  private async send(first: OutboxOp, created: Map<string, string>): Promise<SendOutcome> {
    const userId = this.slice?.meta?.userId ?? ''
    let op = first
    this.inFlight.add(op.seq)
    this.emit()
    try {
      if (op.kind === 'create') {
        if (op.startedAt) {
          // An earlier try may have reached the CRM without an answer coming back: look before sending again.
          const found = await this.findCreated(op)
          if (found) {
            return found
          }
        } else {
          op = { ...op, startedAt: this.now() }
          this.change({ putOps: [op] })
          await this.persistNow()
        }
      }
      return await sendOp(this.api, userId, op, created)
    } finally {
      this.inFlight.delete(op.seq)
    }
  }

  /** The note an earlier, unanswered create call made: the same title, new to this device, made since then. */
  private async findCreated(
    op: Extract<OutboxOp, { kind: 'create' }>
  ): Promise<SendOutcome | null> {
    try {
      const { notes } = await this.api.load()
      const since = (op.startedAt ?? 0) - 120_000
      const known = this.slice?.notes
      const hit = notes.find(
        (note) =>
          !known?.has(note.id) && note.title === op.title && Date.parse(note.createdAt) >= since
      )
      return hit ? { kind: 'ok', created: hit } : null
    } catch (error) {
      return classifySendError(error)
    }
  }

  /** Applies the answer to the copy. Returns true when sending must stop for now. */
  private async settle(
    op: OutboxOp,
    outcome: SendOutcome,
    created: Map<string, string>
  ): Promise<boolean> {
    if (outcome.kind === 'retry' || outcome.kind === 'signed-out') {
      this.stopReason = { kind: outcome.kind, reason: outcome.reason }
      return true
    }
    if (outcome.kind === 'rejected' || outcome.kind === 'gone') {
      this.failures.set(
        op.seq,
        outcome.kind === 'gone' ? 'The note is no longer in the CRM' : outcome.reason
      )
      return false
    }
    this.markSent(op, outcome, created)
    await this.persistNow()
    return false
  }

  private markSent(
    op: OutboxOp,
    outcome: Extract<SendOutcome, { kind: 'ok' }>,
    created: Map<string, string>
  ): void {
    const slice = this.slice
    if (!slice?.meta) {
      return
    }
    if (op.kind === 'create' && outcome.created) {
      this.markCreated(op, outcome.created, created)
      return
    }
    const done = { deleteOps: [op.seq] }
    if (op.kind === 'remove') {
      this.touched.add(op.id)
    }
    if (op.kind === 'update') {
      const note = slice.notes.get(op.id)
      this.touched.add(op.id)
      this.noteSessions.set(op.id, this.now())
      if (note?.remote) {
        const base = {
          title: op.title,
          content: op.content,
          updatedAt: outcome.updatedAt ?? note.remote.updatedAt
        }
        const same = note.title === op.title && note.content === op.content
        const updatedAt = same && outcome.updatedAt ? outcome.updatedAt : note.updatedAt
        this.change({
          ...done,
          putNotes: [{ ...note, remote: base, updatedAt, rev: note.rev + 1 }]
        })
        return
      }
    }
    this.change(done)
  }

  /** A note made here got its CRM id: it takes the id everywhere, keeping the text typed meanwhile. */
  private markCreated(
    op: Extract<OutboxOp, { kind: 'create' }>,
    row: CrmNote,
    created: Map<string, string>
  ): void {
    const slice = this.slice
    if (!slice?.meta) {
      return
    }
    created.set(op.id, row.id)
    this.touched.add(row.id)
    const local = slice.notes.get(op.id)
    const remote = fromRemote(row)
    const same = !!local && local.title === row.title && local.content === row.content
    const note = local
      ? {
          ...remote,
          title: local.title,
          content: local.content,
          updatedAt: same ? row.updatedAt : local.updatedAt,
          rev: local.rev + 1
        }
      : remote
    const notes = new Map(slice.notes)
    notes.delete(op.id)
    if (local) {
      notes.set(row.id, note)
    }
    this.slice = {
      notes,
      meta: {
        ...slice.meta,
        order: slice.meta.order.map((id) => (id === op.id ? row.id : id)),
        selectedId: slice.meta.selectedId === op.id ? row.id : slice.meta.selectedId
      },
      outbox: renameInOutbox(
        slice.outbox.filter((other) => other.seq !== op.seq),
        op.id,
        row.id
      )
    }
    this.emit()
  }

  /** Stops this engine's timers (the page it lived in is going away). Waiting changes stay in the copy. */
  dispose(): void {
    this.disposed = true
    for (const timer of [this.sendTimer, this.retryTimer, this.persistTimer]) {
      if (timer) {
        clearTimeout(timer)
      }
    }
    this.sendTimer = this.retryTimer = this.persistTimer = null
  }
}
