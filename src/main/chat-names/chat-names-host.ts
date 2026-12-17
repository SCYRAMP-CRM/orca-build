import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import type { ChatNameEntry } from '../../shared/chat-names/chat-names-contract'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { createChatOrcaSessionIdResolver } from '../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id'
import { ChatNamesService } from './chat-names-service'
import { chatNameSnapshot } from './chat-names-snapshot'

const services = new WeakMap<OrcaRuntimeService, ChatNamesService>()

// Every workspace's chats, hidden ones too: a chat must not leave the list because it is out of sight.
const WORKTREE_LIMIT = 10_000

async function readChatNames(runtime: OrcaRuntimeService): Promise<ChatNameEntry[]> {
  await runtime.ensureStructuredAgentSessionHost()
  const host = getStructuredAgentSessionHost()
  if (!host) {
    // Sending a list without the chats would remove them from the CRM.
    throw new Error('this host cannot read its chats yet')
  }
  const ps = await runtime.getWorktreePs(WORKTREE_LIMIT, true, false, undefined, {
    includeSidebarHidden: true
  })
  const { store } = host.deps
  const rootOf = createChatOrcaSessionIdResolver()
  return chatNameSnapshot({
    ps,
    chats: store
      .listRecords()
      .filter((record) => host.isSessionTabVisible(record.sessionId))
      .map((record) => ({
        orcaSessionId: rootOf(record.sessionId),
        workspaceId: record.location.workspaceId,
        conversationName: record.conversationName,
        updatedAt: record.updatedAt
      })),
    workspaceName: (workspaceId) => runtime.getWorkspaceLabel(workspaceId, 'local')?.workspace
  })
}

/** This host's one chat-names service. */
export function chatNamesServiceFor(runtime: OrcaRuntimeService): ChatNamesService {
  let service = services.get(runtime)
  if (!service) {
    service = new ChatNamesService(getAppEnvironment().getPath('userData'), () =>
      readChatNames(runtime)
    )
    services.set(runtime, service)
  }
  return service
}
