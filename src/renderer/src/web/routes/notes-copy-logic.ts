import type { CrmNote } from './web-notes-client'
import type { CopyMeta, CopyNote, CopySlice, CopyWrite } from './notes-copy-types'

export const fromRemote = (note: CrmNote): CopyNote => ({
  ...note,
  remote: { title: note.title, content: note.content, updatedAt: note.updatedAt },
  rev: 0
})

export function newMeta(scope: string, userId: string): CopyMeta {
  return { scope, userId, order: [], selectedId: null, checkedAt: 0, notices: [], nextSeq: 1 }
}

/** The notes of a copy in the order shown; notes missing from the order go last. */
export function orderedNotes(slice: CopySlice): CopyNote[] {
  const seen = new Set<string>()
  const result: CopyNote[] = []
  for (const id of slice.meta?.order ?? []) {
    const note = slice.notes.get(id)
    if (note && !seen.has(id)) {
      seen.add(id)
      result.push(note)
    }
  }
  for (const note of slice.notes.values()) {
    if (!seen.has(note.id)) {
      result.push(note)
    }
  }
  return result
}

/** The notes as they are after applying a write to a slice. */
export function applyWrite(slice: CopySlice, write: CopyWrite | undefined): CopySlice {
  const notes = new Map(slice.notes)
  for (const id of write?.deleteNotes ?? []) {
    notes.delete(id)
  }
  for (const note of write?.putNotes ?? []) {
    notes.set(note.id, note)
  }
  const gone = new Set(write?.deleteOps ?? [])
  const put = new Map((write?.putOps ?? []).map((op) => [op.seq, op]))
  const outbox = [
    ...slice.outbox.filter((op) => !gone.has(op.seq) && !put.has(op.seq)),
    ...put.values()
  ]
  outbox.sort((a, b) => a.seq - b.seq)
  return { meta: write?.meta ?? slice.meta, notes, outbox }
}
