import { LOCAL_ID_PREFIX, type OutboxOp } from './notes-copy-types'
import { NotesError, type CrmNote, type NotesClient } from './web-notes-client'

export type SendOutcome =
  | { kind: 'ok'; created?: CrmNote; updatedAt?: string }
  /** The CRM no longer has the note (it answered "not found"). */
  | { kind: 'gone' }
  | { kind: 'signed-out'; reason: string }
  /** Try again later: no connection, the CRM down or busy. */
  | { kind: 'retry'; reason: string }
  /** The CRM said no; sending the same thing again will not help. */
  | { kind: 'rejected'; reason: string }

export function classifySendError(error: unknown): SendOutcome {
  if (!(error instanceof NotesError)) {
    return { kind: 'retry', reason: 'No connection to the CRM' }
  }
  if (error.kind === 'signed-out') {
    return { kind: 'signed-out', reason: 'Sign in to the CRM again' }
  }
  const status = error.status
  if (status === 404) {
    return { kind: 'gone' }
  }
  if (status === undefined || status >= 500 || status === 408 || status === 429) {
    return { kind: 'retry', reason: 'The CRM did not answer' }
  }
  return {
    kind: 'rejected',
    reason:
      status === 403
        ? 'Only the creator or an admin may change this note'
        : `The CRM did not accept it (${status})`
  }
}

/**
 * Sends one waiting change. `userId` is the signed-in person; `created` maps the ids of notes made here to the
 * ids the CRM gave them, so an order that mentions them is sent with the real ids.
 */
export async function sendOp(
  api: NotesClient,
  userId: string,
  op: OutboxOp,
  created: ReadonlyMap<string, string>
): Promise<SendOutcome> {
  try {
    switch (op.kind) {
      case 'create': {
        const note = op.content
          ? await api.create(userId, op.title, op.content)
          : await api.create(userId, op.title)
        return { kind: 'ok', created: note }
      }
      case 'update': {
        const answer = await api.update(op.id, { title: op.title, content: op.content })
        return { kind: 'ok', updatedAt: (answer && answer.updatedAt) || undefined }
      }
      case 'remove':
        await api.remove(op.id)
        return { kind: 'ok' }
      case 'reorder': {
        // The CRM takes at most 200 ids for an order; the first 200 shown are the ones that can be ordered.
        const ids = op.ids
          .map((id) => created.get(id) ?? id)
          .filter((id) => !id.startsWith(LOCAL_ID_PREFIX))
          .slice(0, 200)
        if (ids.length > 0) {
          await api.reorder(ids)
        }
        return { kind: 'ok' }
      }
    }
  } catch (error) {
    const outcome = classifySendError(error)
    // A removal of a note that is already gone is done, not a failure.
    return outcome.kind === 'gone' && op.kind === 'remove' ? { kind: 'ok' } : outcome
  }
}
