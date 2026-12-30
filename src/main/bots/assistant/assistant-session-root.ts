// A /clear-root resolver that reads Orca's session records only when it is first asked. The Assistant's
// checks compare chats by root, but most chats have no Assistant beside them: nothing is read for them.
import { createChatOrcaSessionIdResolver } from '../../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id'

export function lazyChatRoot(): (sessionId: string) => string {
  let resolver: ((sessionId: string) => string) | null = null
  return (sessionId) => (resolver ??= createChatOrcaSessionIdResolver())(sessionId)
}
