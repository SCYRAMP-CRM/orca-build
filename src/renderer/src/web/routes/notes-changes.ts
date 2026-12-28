import { orderedNotes } from './notes-copy-logic'
import { queueCreate, queueEdit, queueRemove, queueReorder } from './notes-outbox'
import { LOCAL_ID_PREFIX, type CopyNote } from './notes-copy-types'
import { NotesStore } from './notes-store'

/** The changes a person makes to the notebook: each lands on this device at once and joins the waiting list. */
export abstract class NotesChanges extends NotesStore {
  protected withMeta(order: (ids: string[]) => string[], selectedId?: string | null) {
    const meta = this.slice?.meta
    return meta
      ? {
          ...meta,
          order: order([...meta.order]),
          selectedId: selectedId === undefined ? meta.selectedId : selectedId
        }
      : undefined
  }

  /** The person has been told; the notices go. */
  dismissNotices(): void {
    const meta = this.slice?.meta
    if (meta && meta.notices.length > 0) {
      this.change({ meta: { ...meta, notices: [] } })
      this.persist()
    }
  }

  select(id: string | null): void {
    const meta = this.withMeta((order) => order, id)
    if (meta) {
      this.change({ meta })
      this.persist()
    }
  }

  /** The person changed a note's title or text. Kept at once; sent after typing stops. */
  edit(id: string, fields: { title: string; content: string }): void {
    const note = this.slice?.notes.get(id)
    if (!note || (note.title === fields.title && note.content === fields.content)) {
      return
    }
    const next: CopyNote = {
      ...note,
      ...fields,
      updatedAt: new Date(this.now()).toISOString(),
      rev: note.rev + 1
    }
    this.lastEdit.set(id, this.now())
    this.change({ putNotes: [next] }, (q) => queueEdit(q, next, this.inFlight))
    this.persist()
  }

  /** A new note at the top. It exists here at once; the CRM gets it a moment later. */
  create(title: string): CopyNote | null {
    const meta = this.slice?.meta
    if (!meta) {
      return null
    }
    const stamp = new Date(this.now()).toISOString()
    const note: CopyNote = {
      id: `${LOCAL_ID_PREFIX}${this.newLocalId()}`,
      title,
      content: '',
      createdAt: stamp,
      updatedAt: stamp,
      remote: null,
      rev: 0
    }
    this.change(
      { putNotes: [note], meta: this.withMeta((order) => [note.id, ...order], note.id) },
      (q) => queueCreate(q, note)
    )
    this.persist(0)
    return note
  }

  /** Deletes a note here; the CRM is told afterwards (nothing is sent for a note it never had). */
  remove(id: string): void {
    const slice = this.slice
    const note = slice?.notes.get(id)
    if (!slice || !note) {
      return
    }
    const order = orderedNotes(slice)
      .map((other) => other.id)
      .filter((other) => other !== id)
    this.change({ deleteNotes: [id], meta: this.withMeta(() => order, order[0] ?? null) }, (q) =>
      queueRemove(q, id, !!note.remote, this.inFlight)
    )
    this.persist(0)
  }

  /** The list was dragged into a new order. */
  reorder(ids: readonly string[]): void {
    this.change({ meta: this.withMeta(() => [...ids]) }, (q) => queueReorder(q, ids, this.inFlight))
    this.persist(0)
  }
}
