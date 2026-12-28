import type { CopyNote, OutboxOp } from './notes-copy-types'

// The waiting list: what was changed on this device and has not reached the CRM yet. Plain functions on a list;
// the engine keeps it in memory and in the copy. Changes of one note are folded into one call, except while a
// call for that note is on its way (`inFlight`): those go after it as a call of their own.

export type Queue = { outbox: OutboxOp[]; nextSeq: number }

export const cleanTitle = (title: string): string => title.trim() || 'Untitled note'

const without = (q: Queue, drop: (op: OutboxOp) => boolean): OutboxOp[] =>
  q.outbox.filter((op) => !drop(op))

function add(q: Queue, make: (seq: number) => OutboxOp): Queue {
  return { outbox: [...q.outbox, make(q.nextSeq)], nextSeq: q.nextSeq + 1 }
}

/** A note's text or title changed. */
export function queueEdit(q: Queue, note: CopyNote, inFlight: ReadonlySet<number>): Queue {
  const title = cleanTitle(note.title)
  const base = note.remote
  // A note whose create call is on its way gets its later changes as an update, sent after the create.
  const update =
    !!base ||
    q.outbox.some((op) => op.kind === 'create' && op.id === note.id && inFlight.has(op.seq))
  const open = (op: OutboxOp): boolean =>
    !inFlight.has(op.seq) &&
    op.kind === (update ? 'update' : 'create') &&
    'id' in op &&
    op.id === note.id
  const found = q.outbox.find(open)
  if (found && (found.kind === 'create' || found.kind === 'update')) {
    if (base && title === base.title && note.content === base.content) {
      // Typed back to what the CRM has: nothing is left to send.
      return { ...q, outbox: without(q, (op) => op.seq === found.seq) }
    }
    return {
      ...q,
      outbox: q.outbox.map((op) =>
        op.seq === found.seq ? { ...found, title, content: note.content } : op
      )
    }
  }
  if (base && title === base.title && note.content === base.content) {
    return q
  }
  return add(q, (seq) =>
    update
      ? { seq, kind: 'update', id: note.id, title, content: note.content }
      : { seq, kind: 'create', id: note.id, title, content: note.content }
  )
}

/** A note made on this device: sent as a create call carrying its title and text. */
export function queueCreate(q: Queue, note: CopyNote): Queue {
  return add(q, (seq) => ({
    seq,
    kind: 'create',
    id: note.id,
    title: cleanTitle(note.title),
    content: note.content
  }))
}

/** A note was deleted here. A note the CRM never saw just disappears from the list; no call is made. */
export function queueRemove(
  q: Queue,
  id: string,
  existsInCrm: boolean,
  inFlight: ReadonlySet<number>
): Queue {
  const kept = without(
    q,
    (op) => 'id' in op && op.id === id && !inFlight.has(op.seq) && op.kind !== 'remove'
  )
  const sending = q.outbox.some((op) => 'id' in op && op.id === id && inFlight.has(op.seq))
  const already = kept.some((op) => op.kind === 'remove' && op.id === id)
  if (already || (!existsInCrm && !sending)) {
    return { ...q, outbox: kept }
  }
  return add({ ...q, outbox: kept }, (seq) => ({ seq, kind: 'remove', id }))
}

/** The whole order, last word wins: one call however often notes were dragged. */
export function queueReorder(
  q: Queue,
  ids: readonly string[],
  inFlight: ReadonlySet<number>
): Queue {
  const kept = without(q, (op) => op.kind === 'reorder' && !inFlight.has(op.seq))
  return add({ ...q, outbox: kept }, (seq) => ({ seq, kind: 'reorder', ids: [...ids] }))
}

/** After a note made here got its CRM id: every waiting call about it follows. */
export function renameInOutbox(outbox: readonly OutboxOp[], from: string, to: string): OutboxOp[] {
  return outbox.map((op) => {
    if (op.kind === 'reorder') {
      return { ...op, ids: op.ids.map((id) => (id === from ? to : id)) }
    }
    return op.id === from ? { ...op, id: to } : op
  })
}

/** What to write to the copy so that `before` becomes `after` (by identity of each call). */
export function diffOutbox(
  before: readonly OutboxOp[],
  after: readonly OutboxOp[]
): { putOps: OutboxOp[]; deleteOps: number[] } {
  const old = new Map(before.map((op) => [op.seq, op]))
  const now = new Set(after.map((op) => op.seq))
  return {
    putOps: after.filter((op) => old.get(op.seq) !== op),
    deleteOps: before.filter((op) => !now.has(op.seq)).map((op) => op.seq)
  }
}
