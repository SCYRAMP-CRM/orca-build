import { applyWrite, newMeta } from './notes-copy-logic'
import { mergeCheck } from './notes-merge'
import { NotesSender } from './notes-sender'
import {
  CHECK_EVERY_MS,
  NOTES_MAX_PAGES,
  NOTES_PAGE_SIZE,
  type CopySlice
} from './notes-copy-types'
import { NotesError, type CrmNote } from './web-notes-client'

/** A note opened for editing shows the CRM's newer text first when the last look is older than this. */
export const OPEN_FRESH_MS = 10_000
/** An editing session: sends within this long of the last look or send need no new look at the CRM. */
export const SESSION_MS = 60_000
/** A look this young counts as the look before sending. */
const JUST_LOOKED_MS = 2000

export type CheckOptions = {
  /** Skip the look when the last one is younger than this (default five minutes). */
  maxAgeMs?: number
  /** A look made just before sending: text typed a moment ago is judged too. */
  verify?: boolean
}

/** Looking at the CRM: the quiet check, more pages on request, and the look before the first send of a session. */
export abstract class NotesChecker extends NotesSender {
  private checkRun: Promise<boolean> | null = null
  private nextPage = 0
  /** How many pages of the notebook are shown (a note can move between pages, so counting notes is not enough). */
  private pagesShown = 0

  protected isStale(maxAgeMs = CHECK_EVERY_MS): boolean {
    const meta = this.slice?.meta
    return !meta || this.now() - meta.checkedAt >= maxAgeMs || meta.checkedAt > this.now()
  }

  /** Looks at the CRM now. `force` ignores the age rule. True when the copy is now as fresh as asked. */
  async check(force = false, loud = true, options: CheckOptions = {}): Promise<boolean> {
    await this.ensureReady()
    const maxAge = options.maxAgeMs ?? CHECK_EVERY_MS
    if (!force && !this.isStale(maxAge)) {
      return true
    }
    if (!this.checkRun) {
      this.checking = true
      this.checkRun = this.lock('orca-notes-check', async () => {
        if (!force) {
          // Another tab may have just checked: take in its copy and look again.
          await this.reloadFromDb()
          if (!this.isStale(maxAge)) {
            return true
          }
        }
        return this.runCheck(loud, !!options.verify)
      }).finally(() => {
        this.checking = false
        this.checkRun = null
        if (this.view.kind === 'ready') {
          this.emit()
        }
      })
    }
    return this.checkRun
  }

  /** A note was opened for editing (or Notes opened): look at the CRM first if the last look is a few seconds old. */
  noteOpened(): void {
    void this.check(false, false, { maxAgeMs: OPEN_FRESH_MS })
  }

  private shownPages(): number {
    if (this.pagesShown > 0) {
      return this.pagesShown
    }
    const known = [...(this.slice?.notes.values() ?? [])].filter((note) => note.remote).length
    return Math.max(1, Math.ceil(known / NOTES_PAGE_SIZE))
  }

  /** Reads the next page of a notebook longer than one page. */
  async loadMore(): Promise<void> {
    this.nextPage = this.shownPages() + 1
    await this.check(true, false)
  }

  protected override async verifyBeforeSend(id: string): Promise<'ok' | 'retry' | 'signed-out'> {
    const last = this.noteSessions.get(id)
    const looked = this.slice?.meta?.checkedAt ?? 0
    const sameSession = last !== undefined && last <= this.now() && this.now() - last < SESSION_MS
    const justLooked = looked <= this.now() && this.now() - looked < JUST_LOOKED_MS
    if (sameSession || justLooked) {
      return 'ok'
    }
    // The CRM's change has no condition, so the only protection is to look first, once per editing session.
    if (await this.check(true, false, { verify: true })) {
      return 'ok'
    }
    return this.checkError === 'signed-out' ? 'signed-out' : 'retry'
  }

  private emptySlice(scope: string, userId: string): CopySlice {
    return { meta: newMeta(scope, userId), notes: new Map(), outbox: [] }
  }

  private async runCheck(loud: boolean, verify: boolean): Promise<boolean> {
    if (this.view.kind !== 'ready' && loud) {
      this.emit({ kind: 'loading' })
    } else if (this.view.kind === 'ready') {
      this.emit()
    }
    this.touched = new Set()
    // "Show more" reads only the next page; a look reads as many pages as are shown.
    const fromPage = this.nextPage || 1
    const pages = this.nextPage ? 1 : Math.min(NOTES_MAX_PAGES, this.shownPages())
    const append = this.nextPage > 0
    this.nextPage = 0
    this.pagesShown = append ? fromPage : pages
    let result: { userId: string; notes: CrmNote[]; total?: number | null }
    try {
      result = await this.api.load({ pages, ...(append ? { fromPage } : {}) })
    } catch (error) {
      const failure = error instanceof NotesError ? error.kind : 'failed'
      this.checkError = failure
      if (this.view.kind === 'ready' && failure === 'failed') {
        this.emit()
      } else if (loud || this.view.kind === 'ready') {
        this.hidden = failure === 'failed' ? null : failure
        this.emit(this.hidden ? undefined : { kind: 'failed', failure })
      }
      return false
    }
    this.checkError = null
    this.hidden = null
    if (this.scope && this.scope !== result.userId) {
      // Somebody else is signed in now: the previous person's copy goes, and is never shown to them.
      await this.db?.removeScope(this.scope).catch(() => {})
      this.scope = null
      this.slice = null
      this.pointerScope = null
      this.resetSaved(null)
      this.failures.clear()
    }
    const scope = result.userId
    const base = this.slice ?? this.emptySlice(scope, result.userId)
    const hold = verify ? new Set(this.held) : this.holdSet()
    for (const id of this.touched) {
      hold.add(id)
    }
    const shown = append
      ? (fromPage - 1) * NOTES_PAGE_SIZE + result.notes.length
      : result.notes.length
    const reachedEnd =
      result.total != null
        ? shown >= result.total
        : result.notes.length < (append ? 1 : pages) * NOTES_PAGE_SIZE
    const complete = !append && reachedEnd
    this.more = reachedEnd
      ? null
      : { remaining: result.total != null ? result.total - shown : null }
    const write = mergeCheck(base, result.notes, {
      scope,
      userId: result.userId,
      now: this.now(),
      hold,
      complete,
      append,
      inFlight: this.inFlight,
      newId: () => this.newLocalId(),
      seqBase: this.seqBase(),
      suffix: '(copy from this device)'
    })
    for (const op of write.putOps ?? []) {
      this.lastSeq = Math.max(this.lastSeq, op.seq)
    }
    this.slice = applyWrite(base, write)
    this.scope = scope
    this.emit()
    void this.persistNow()
    return true
  }

  /** Notes the check must not replace (text being typed). */
  hold(ids: Iterable<string>): void {
    this.held = new Set(ids)
  }
}
