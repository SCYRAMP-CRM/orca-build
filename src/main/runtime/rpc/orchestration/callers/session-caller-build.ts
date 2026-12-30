import type { OrcaRuntimeService } from '../../../orca-runtime'
import type { OrchestrationSessionCaller } from '../../../orchestration/addressing/orchestration-caller-identity'
import { resolveOrcaSessionParty } from '../../../orchestration/addressing/orchestration-party'
import { readActingSessionRecord } from './orchestration-session-caller'

/** The caller a session is, as Orca verified it: used for a start the Assistant's line makes later on
 *  its behalf, as that session. Throws the refusal, if any. */
export async function buildSessionCaller(
  runtime: OrcaRuntimeService,
  claimed: unknown,
  method: string
): Promise<OrchestrationSessionCaller> {
  const { sessionId, record } = await readActingSessionRecord(runtime, claimed, method)
  return Object.freeze({
    ...resolveOrcaSessionParty(sessionId, runtime.getOrchestrationDb()),
    sessionId,
    workspaceId: record.location.workspaceId
  })
}
