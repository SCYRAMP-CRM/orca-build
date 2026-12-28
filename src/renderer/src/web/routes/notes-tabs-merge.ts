import type { CopyNote } from './notes-copy-types'
import { cleanTitle } from './notes-outbox'

export const COPY_OTHER_WINDOW = '(copy from another window)'

/** A note kept apart: the same words under a new id, not yet known to the CRM. */
export function copyOf(note: CopyNote, id: string, suffix: string): CopyNote {
  return {
    id: `local-${id}`,
    title: `${cleanTitle(note.title)} ${suffix}`,
    content: note.content,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    remote: null,
    rev: 0
  }
}

/**
 * Decides which of this tab's note writes may go into the shared copy. A note another tab changed the text of
 * since this tab last synced (or deleted) is refused: that tab's version stands and the caller keeps this
 * tab's words as a separate note. Where the other tab only changed what the CRM holds (its baseline), this
 * tab's words are written on top of that baseline.
 */
export function guardWrites(
  wanted: readonly CopyNote[],
  there: ReadonlyMap<string, CopyNote>,
  synced: ReadonlyMap<string, CopyNote>
): { put: CopyNote[]; refused: CopyNote[] } {
  const put: CopyNote[] = []
  const refused: CopyNote[] = []
  for (const note of wanted) {
    const theirs = there.get(note.id)
    const known = synced.get(note.id)
    if (!known) {
      put.push(note)
      continue
    }
    const sameAsMine = !!theirs && theirs.title === note.title && theirs.content === note.content
    const theirsChanged =
      !theirs || theirs.title !== known.title || theirs.content !== known.content
    if (theirsChanged && !sameAsMine) {
      const mineChanged = note.title !== known.title || note.content !== known.content
      if (mineChanged) {
        refused.push(note)
      }
      continue
    }
    const baselineIsMine = note.remote !== known.remote
    put.push(
      theirs && !baselineIsMine
        ? { ...note, remote: theirs.remote, rev: Math.max(note.rev, theirs.rev) + 1 }
        : note
    )
  }
  return { put, refused }
}
