// The one place a chat's saved access is written when the owner asks through the Assistant. It takes
// the route a pick in the app takes, so the chat is saved, its open screens follow at once and a
// running agent that can switch does. It is not recorded as a pick made by hand.
import { AGENT_CHAT_PERMISSION_MODE_OPTION_ID } from '../../../shared/agent-launch/permissions/agent-chat-permission-mode-option-id'
import { computeAgentSessionPayloadFingerprint } from '../../../shared/agent-session/lifecycle/operations/agent-session-mutation-envelope'
import type { StructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-host'
import { mintAgentSessionOperationId } from '../../runtime/orchestration/mailbox/structured-pointer/structured-pointer-operation-id'

export type ChatAccessMode = 'full-access' | 'ask'

/** Null when saved, else why the chat did not take it. */
export async function writeChatAccess(
  host: StructuredAgentSessionHost,
  sessionId: string,
  mode: ChatAccessMode,
  callerKey: string
): Promise<string | null> {
  const record = host.deps.store.getRecord(sessionId)
  if (!record) {
    return 'Orca has no record of this chat.'
  }
  const fields = { key: AGENT_CHAT_PERMISSION_MODE_OPTION_ID, value: mode }
  const result = await host.mutations.setOption(
    { callerKey },
    {
      envelope: {
        sessionId,
        clientOperationId: mintAgentSessionOperationId(Date.now()),
        expectedRuntimeFence: record.lease.runtimeFence,
        payloadFingerprint: computeAgentSessionPayloadFingerprint({
          method: 'agentSession.setOption',
          sessionId,
          fields
        })
      },
      ...fields
    }
  )
  return result.ok ? null : result.refusal.message
}
