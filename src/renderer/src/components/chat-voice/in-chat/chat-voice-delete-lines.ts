// Deleting the saved call text (item 358): on the owner's Orca server for every chat that has lines, in this device's copy, and in the
// call that is open now. Only the owner's own devices get here: a colleague's device is refused by the server, and says so.
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { clearedAtOf, SAVED_LINES_DELETE_CAPABILITY } from './chat-voice-saved-lines'

export type DeleteLinesPorts = {
  supports(target: RuntimeClientTarget, capability: string): Promise<boolean>
  call(target: RuntimeClientTarget, method: string, params: unknown): Promise<unknown>
}

export type DeleteLinesResult = {
  /** Chat keys whose lines the server removed (and the voice service of an open call is told to forget). */
  deleted: string[]
  /** For each deleted chat, up to when the server cleared its lines (seconds): nothing at or before it is shown any more. */
  clearedAt: Record<string, number>
  /** Chat keys on a server that cannot delete, or refused, or did not answer: only this device's copy went. */
  notDeleted: string[]
}

/** `host:sessionId` as chatVoiceKey writes it, back to where the chat is. */
export function chatOfKey(key: string): { sessionId: string; target: RuntimeClientTarget } | null {
  const at = key.indexOf(':')
  if (at <= 0 || at === key.length - 1) {
    return null
  }
  const host = key.slice(0, at)
  const sessionId = key.slice(at + 1)
  return {
    sessionId,
    target: host === 'local' ? { kind: 'local' } : { kind: 'environment', environmentId: host }
  }
}

/** Asks each chat's server to delete its saved lines; one chat's failure never stops the others. */
export async function deleteSavedLines(
  keys: readonly string[],
  ports: DeleteLinesPorts
): Promise<DeleteLinesResult> {
  const result: DeleteLinesResult = { deleted: [], clearedAt: {}, notDeleted: [] }
  for (const key of new Set(keys)) {
    const chat = chatOfKey(key)
    if (!chat) {
      continue
    }
    try {
      if (!(await ports.supports(chat.target, SAVED_LINES_DELETE_CAPABILITY))) {
        result.notDeleted.push(key)
        continue
      }
      const answer = await ports.call(chat.target, 'chatVoiceLines.delete', {
        sessionId: chat.sessionId
      })
      result.deleted.push(key)
      result.clearedAt[key] = clearedAtOf(answer)
    } catch {
      result.notDeleted.push(key)
    }
  }
  return result
}
