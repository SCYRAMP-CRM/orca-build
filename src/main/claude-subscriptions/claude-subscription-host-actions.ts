// The subscription service's needs, answered by the structured chat host on this computer.

import { randomUUID } from 'node:crypto'
import { NATIVE_CHAT_USAGE_LIMIT_CONTINUE_MESSAGE } from '../../shared/native-chat/transcript/continuation/native-chat-usage-limit-cut'
import { structuredAgentSessionMessageSendMutation } from '../../shared/agent-session/requests/structured-agent-session-send-mutation'
import { createStructuredAgentSessionOperationId } from '../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { structuredAgentSessionConversationFence } from '../native-chat/agent-session-wire/host/structured-agent-session-provider-child'
import { usageLimitContinueMutation } from '../native-chat/agent-session-wire/recovery/structured-agent-session-usage-limit-continue-message'
import { isHeldRestartCarryOn } from '../runtime/agent-session/lifecycle/structured-agent-session-held-continuation'
import type { ClaudeSubscriptionHost } from './claude-chat-subscriptions'

const CALLER = { callerKey: 'trusted-local:claude-subscription' }

export function claudeSubscriptionHostActions(
  startedByOwner: (sessionId: string) => boolean
): ClaudeSubscriptionHost {
  const host = () => getStructuredAgentSessionHost()
  return {
    coverage(sessionId) {
      const store = host()?.deps.store
      const location = store?.getRecord(sessionId)?.location
      if (!location || location.executionHostId !== store?.hostId || location.wslDistro !== null) {
        return 'not-covered'
      }
      return startedByOwner(sessionId) ? 'covered' : 'not-yours'
    },
    isReplying: (sessionId) => Boolean(host()?.deps.adapter.liveTurnId?.(sessionId)),
    chatName: (sessionId) => host()?.deps.store.getRecord(sessionId)?.conversationName ?? null,
    releaseIdleAgent: async (sessionId) => {
      await host()?.releaseIdleSession(sessionId, true)
    },
    async pendingSends(sessionId) {
      const reads = await host()?.journalReads(sessionId)
      return ((await reads?.pendingSubmissions()) ?? []).map((sent) => sent.clientMessageId)
    },
    async resend(sessionId, messageIds) {
      const current = host()
      if (!current) {
        return []
      }
      const reads = await current.journalReads(sessionId)
      const again: string[] = []
      for (const messageId of messageIds) {
        const sent = await reads.submission(messageId)
        const body = await reads.submissionBody(messageId)
        // Another agent's message (a worker's brief, mail) is its sender's to send again, not ours.
        if (sent?.dispatchState !== 'rejected' || !body || body.from) {
          continue
        }
        if (
          await isHeldRestartCarryOn(
            () => current.deps.journalDatabase.stateDirectory,
            sessionId,
            body
          )
        ) {
          continue
        }
        const operationId = createStructuredAgentSessionOperationId(randomUUID)
        await current.send(
          CALLER,
          structuredAgentSessionMessageSendMutation({
            sessionId,
            clientOperationId: operationId,
            expectedRuntimeFence: structuredAgentSessionConversationFence(
              current.deps.store,
              sessionId
            ),
            body
          })
        )
        again.push(operationId)
      }
      return again
    },
    async stopAgent(sessionId, why) {
      const current = host()
      await current?.serialize(sessionId, () =>
        current.lifetime.stopAgent(sessionId, { cause: 'host-stop', reason: why })
      )
    },
    async usageLimitCut(sessionId) {
      const current = host()
      if (!current) {
        return null
      }
      await current.flushStreamedEvents(sessionId)
      return (await current.journalReads(sessionId)).usageLimitCut()
    },
    async continueReply(sessionId, cut) {
      const current = host()
      if (!current) {
        return
      }
      const expectedRuntimeFence = structuredAgentSessionConversationFence(
        current.deps.store,
        sessionId
      )
      const message = cut
        ? await usageLimitContinueMutation({
            sessionId,
            cut,
            at: Date.now(),
            expectedRuntimeFence
          })
        : structuredAgentSessionMessageSendMutation({
            sessionId,
            clientOperationId: createStructuredAgentSessionOperationId(randomUUID),
            expectedRuntimeFence,
            body: {
              kind: 'message',
              role: 'user',
              blocks: [{ type: 'text', text: NATIVE_CHAT_USAGE_LIMIT_CONTINUE_MESSAGE }]
            }
          })
      await current.send(CALLER, message)
    }
  }
}
