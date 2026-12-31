// Full access asked for while a chat's reply is running. A Claude agent this app started takes a
// new mode only with its next message, so the cards of the rest of the reply would keep coming.
// This lets the ordinary ones pass for that one agent, under the same limits as Full access itself:
// never a question, a plan approval or a held job's card, and not while the agent plans. It ends by
// itself: once the chat's saved mode is no longer Full access, or its agent is another one.
import { getStructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/host/structured-agent-session-registry'

/** The running agent each chat's pass was given for, by its runtime fence. */
const passes = new Map<string, number>()

export function passRunningClaudeReply(sessionId: string, fence: number): void {
  passes.set(sessionId, fence)
}

export function endRunningClaudePass(sessionId: string): void {
  passes.delete(sessionId)
}

/** `inPlan` unknown counts as planning: no pass without knowing. */
export function runningClaudePassAllows(sessionId: string, inPlan?: () => boolean): boolean {
  const fence = passes.get(sessionId)
  if (fence === undefined) {
    return false
  }
  const record = getStructuredAgentSessionHost()?.deps.store.getRecord(sessionId)
  if (record?.permissionMode !== 'full-access' || record.lease.runtimeFence !== fence) {
    passes.delete(sessionId)
    return false
  }
  return inPlan?.() === false
}
