// A chat that asks for an update is answered "handed over" and its script ends, so a failure is
// said in the chat by the server.

import { AGENT_SESSION_TURN_NOTICE_PRESENTATION } from '../../../shared/agent-session/journal/agent-session-turn-notice'
import {
  clearUpdateFailure,
  readUpdateFailure
} from '../../../shared/orca-watchdog/watchdog-state-reads'
import { writeStructuredAgentSessionOrcaNote } from '../../native-chat/agent-session-wire/structured-agent-session-orca-note'
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'

const FOLLOW_UP =
  'Send a message here to have it check which version Orca is on and what went wrong.'
export const UPDATE_FAILED_TEXT = {
  publish: `The update this chat asked for did not go through. ${FOLLOW_UP}`,
  rollback: `The return to the earlier version this chat asked for did not go through. ${FOLLOW_UP}`
}

/** Kept on file until it is said: a server still starting up says it at a later look. */
export async function tellUpdateFailure(
  dataDir: string,
  host = getStructuredAgentSessionHost()
): Promise<void> {
  const failure = await readUpdateFailure(dataDir)
  if (!failure || !host) {
    return
  }
  // A chat that is gone has nothing left to say it in.
  if (host.deps.store.getRecord(failure.session)) {
    await writeStructuredAgentSessionOrcaNote(
      host,
      failure.session,
      `update-failed:${failure.at}`,
      {
        kind: 'status',
        text: UPDATE_FAILED_TEXT[failure.action === 'rollback' ? 'rollback' : 'publish'],
        tone: 'warning',
        presentation: AGENT_SESSION_TURN_NOTICE_PRESENTATION
      }
    )
  }
  await clearUpdateFailure(dataDir)
}
