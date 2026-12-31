// A job of the Assistant that the owner set to ask, by hand or through the Assistant: its cards are
// for a person. Its jobs carry no hold, so nothing marks those cards when they are made; this is
// asked where an agent's answer is applied instead, which also covers cards already waiting.
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { loadAssistantTreeContext } from './assistant-context'
import { readChosenAccess } from './assistant-job-permissions'
import { isAssistantSpawned } from './assistant-tree'

export async function assistantJobAsksByChoice(
  runtime: Parameters<typeof loadAssistantTreeContext>[0],
  sessionId: string
): Promise<boolean> {
  // Null is a record of choices that cannot be read.
  const chosen = await readChosenAccess().then(Object.keys, () => null)
  // Nobody chose for any chat: nothing else is looked at.
  if (chosen?.length === 0) {
    return false
  }
  let sameJob: (other: string) => boolean
  try {
    const tree = await loadAssistantTreeContext(runtime)
    const job = tree.canonical(sessionId)
    if (!isAssistantSpawned(tree, job)) {
      return false
    }
    sameJob = (other) => tree.canonical(other) === job
  } catch {
    // A tree that cannot be read names no job of the Assistant.
    return false
  }
  if (
    getStructuredAgentSessionHost()?.deps.store.getRecord(sessionId)?.permissionMode ===
    'full-access'
  ) {
    return false
  }
  // An unreadable record leaves the card to a person.
  return chosen === null || chosen.some(sameJob)
}
