import type { CrmNote } from './web-notes-client'
import { fromRemote, newMeta } from './notes-copy-logic'
import { diffOutbox, queueCreate, cleanTitle } from './notes-outbox'
import { LOCAL_ID_PREFIX, type CopyNote, type CopySlice, type CopyWrite } from './notes-copy-types'

/**
 * True when the CRM's note is not the one this device last saw. Compared by the CRM's updatedAt; the same
 * words under a new stamp (the CRM trims the text it stores) are not a change.
 */
export function changedElsewhere(local: CopyNote, remote: CrmNote): boolean {
  const base = local.remote
  if (!base || remote.updatedAt === base.updatedAt) {
    return false
  }
  return !(remote.title === base.title && remote.content.trim() === base.content.trim())
}

export type CheckInput = {
  scope: string
  userId: string
  now: number
  /** Notes the check leaves alone: text typed a moment ago, a call on its way, or just written to the CRM. */
  hold: ReadonlySet<string>
  /** True when the list holds every note of the notebook; otherwise a missing note proves nothing. */
  complete: boolean
  /** The list is only the next page: its notes go after the ones already shown. */
  append?: boolean
  /** Sequence numbers of calls on their way. */
  inFlight: ReadonlySet<number>
  /** Makes the id of a note kept as a copy on this device. */
  newId: () => string
  /** First sequence number free for new waiting calls. */
  seqBase: number
  /** Said once to the person when the check kept a copy. */
  suffix: string
}

const sameWords = (
  a: { title: string; content: string },
  b: { title: string; content: string }
): boolean => a.title.trim() === b.title.trim() && a.content.trim() === b.content.trim()

/**
 * Folds the CRM's list into a copy. New notes appear, untouched notes follow the CRM, notes removed there go.
 * A note changed here (a call waits) and changed there as well loses neither: the CRM's text stays in the note
 * and the text from this device becomes a separate note, sent as a new one. The same when the note was
 * deleted there. Nothing typed a moment ago or on its way is touched. Returns what to write.
 */
export function mergeCheck(
  slice: CopySlice,
  remote: readonly CrmNote[],
  input: CheckInput
): CopyWrite {
  const meta = slice.meta ?? newMeta(input.scope, input.userId)
  const putNotes: CopyNote[] = []
  const deleteNotes: string[] = []
  const notices: string[] = []
  const after = new Map<string, string>()
  const instead = new Map<string, string>()
  let outbox = slice.outbox
  let nextSeq = input.seqBase
  const remoteIds = new Set(remote.map((note) => note.id))
  const truncated = !input.complete
  const skip = new Set(input.hold)
  const waiting = new Set<string>()
  for (const op of slice.outbox) {
    if (op.kind === 'reorder') {
      continue
    }
    if (input.inFlight.has(op.seq) || op.kind === 'remove') {
      skip.add(op.id)
    } else {
      waiting.add(op.id)
    }
  }
  const dropWaiting = (id: string): void => {
    outbox = outbox.filter(
      (op) => op.kind === 'reorder' || op.id !== id || input.inFlight.has(op.seq)
    )
  }
  const keepAsCopy = (local: CopyNote, original: 'changed' | 'deleted'): string => {
    const copy: CopyNote = {
      id: `${LOCAL_ID_PREFIX}${input.newId()}`,
      title: `${cleanTitle(local.title)} ${input.suffix}`,
      content: local.content,
      createdAt: local.createdAt,
      updatedAt: local.updatedAt,
      remote: null,
      rev: 0
    }
    const q = queueCreate({ outbox, nextSeq }, copy)
    outbox = q.outbox
    nextSeq = q.nextSeq
    putNotes.push(copy)
    notices.push(
      original === 'changed'
        ? `“${cleanTitle(local.title)}” was also changed elsewhere. Your text from this device is kept in a separate note.`
        : `“${cleanTitle(local.title)}” was deleted elsewhere. Your changes are kept in a separate note.`
    )
    return copy.id
  }

  for (const row of remote) {
    const local = slice.notes.get(row.id)
    if (!local) {
      // A note deleted here a moment ago may still be on the CRM's list: it stays deleted.
      if (!skip.has(row.id)) {
        putNotes.push(fromRemote(row))
      }
    } else if (skip.has(row.id) || !local.remote) {
      continue
    } else if (changedElsewhere(local, row)) {
      if (waiting.has(row.id) && !sameWords(local, row)) {
        after.set(row.id, keepAsCopy(local, 'changed'))
      }
      if (waiting.has(row.id)) {
        dropWaiting(row.id)
      }
      putNotes.push({ ...fromRemote(row), rev: local.rev + 1 })
    } else if (row.updatedAt !== local.remote.updatedAt) {
      // Same words under a new stamp: take the stamp, keep the text.
      putNotes.push({
        ...local,
        updatedAt: waiting.has(row.id) ? local.updatedAt : row.updatedAt,
        remote: { ...local.remote, updatedAt: row.updatedAt }
      })
    }
  }
  for (const local of slice.notes.values()) {
    // A page-full answer may hide notes; a note only on this device is never the CRM's to remove.
    if (remoteIds.has(local.id) || !local.remote || truncated || skip.has(local.id)) {
      continue
    }
    deleteNotes.push(local.id)
    if (waiting.has(local.id)) {
      instead.set(local.id, keepAsCopy(local, 'deleted'))
      dropWaiting(local.id)
    }
  }
  return {
    meta: {
      ...meta,
      userId: input.userId,
      ...orderAfterCheck(slice, remote, deleteNotes, after, instead, !!input.append),
      checkedAt: input.now,
      notices: [...meta.notices, ...notices]
    },
    putNotes,
    deleteNotes,
    ...diffOutbox(slice.outbox, outbox)
  }
}

function orderAfterCheck(
  slice: CopySlice,
  remote: readonly CrmNote[],
  deleteNotes: readonly string[],
  after: ReadonlyMap<string, string>,
  instead: ReadonlyMap<string, string>,
  append: boolean
): { order: string[]; selectedId: string | null } {
  const gone = new Set(deleteNotes.filter((id) => !instead.has(id)))
  const known = (slice.meta?.order ?? []).filter((id) => slice.notes.has(id) && !gone.has(id))
  const localOnly = [...slice.notes.values()].filter((note) => !note.remote).map((note) => note.id)
  const keepOrder = slice.outbox.some((op) => op.kind === 'reorder')
  const fresh = remote.map((note) => note.id).filter((id) => !slice.notes.has(id))
  const base = append
    ? [...known, ...fresh]
    : keepOrder
      ? [...fresh, ...known]
      : [...localOnly, ...remote.map((note) => note.id), ...known]
  // A copy kept for a note deleted elsewhere goes to the top, where a new note would be seen.
  const order = [
    ...new Set([
      ...instead.values(),
      ...base.flatMap((id) =>
        instead.has(id) ? [] : after.has(id) ? [id, after.get(id) ?? id] : [id]
      )
    ])
  ]
  const wanted = slice.meta?.selectedId ?? null
  const selected = wanted ? (instead.get(wanted) ?? wanted) : null
  return { order, selectedId: selected && order.includes(selected) ? selected : (order[0] ?? null) }
}
