// Where an item's change mail goes (step 9): an item stays in the Assistant's chat, but the owner's
// own changes to an item given to an instance go to that instance. An instance's own changes keep
// going to the Assistant, as every change a chat did not make goes to the chat that owns the item.
import { readAssistantBook } from './assistant-book'

/** The instance chat that holds all of these items' jobs, or null (then the mail goes to the item's own chat). */
export function botItemOwnerMailTarget(
  changes: readonly { event: { actor: { kind: string } }; item: { uid: string } }[]
): string | null {
  if (changes.length === 0 || !changes.some(({ event }) => event.actor.kind === 'owner')) {
    return null
  }
  const jobs = readAssistantBook().jobs
  const targets = new Set(
    changes.map(
      ({ item }) => jobs.find((job) => job.itemUid === item.uid)?.instanceSessionId ?? null
    )
  )
  const only = targets.size === 1 ? [...targets][0] : null
  return only ?? null
}
