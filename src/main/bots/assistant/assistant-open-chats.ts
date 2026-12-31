// The owner's open chats on this computer, of any bot, and the workers', as the Assistant may name
// and change them. A chat of another person, of another computer or a group's member is never
// listed, only counted or refused; a terminal job is not a chat here.
import { actsForOwner } from '../../../shared/bots/bot-acts-for'
import { botHomeOfSession } from '../../../shared/bots/bot-home-of'
import type { AgentSessionRecord } from '../../../shared/agent-session/lifecycle/agent-session-record'
import { folderWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
import type { StructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-host'
import { createChatOrcaSessionIdResolver } from '../../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id'
import { clearedInto } from '../../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import { readDispatchStarters } from '../../runtime/orchestration/db/dispatch-context/dispatch-starters'
import { structuredWorkerHostScope } from '../../runtime/orchestration/terminal-authority/structured-sessions/structured-worker-identity'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { readBotConversationActsFor } from '../bot-conversation-acts-for'
import { isBotBackgroundRun } from '../bot-background-run-records'
import { chatWorkPerson } from '../team-share/chat-work-person'
import { type AssistantTreeContext, assistantRole } from './assistant-tree'

export type OpenChat = {
  sessionId: string
  /** The id the chat keeps through /clear, which is what the Assistant names it by. */
  id: string
  name: string
  bot: string | null
  kind: 'assistant' | 'instance' | 'worker' | 'home' | 'chat'
  record: AgentSessionRecord
}

export type ChatJudgement =
  | { kind: 'owners'; chat: OpenChat }
  | { kind: 'other-person' }
  | { kind: 'refused'; why: string }
  /** Not a chat at all here: gone, cleared into a successor, or Orca's own background run. */
  | { kind: 'none' }

export function chatJudge(
  runtime: OrcaRuntimeService,
  host: StructuredAgentSessionHost,
  tree: AssistantTreeContext
): (sessionId: string) => ChatJudgement {
  const { store } = host.deps
  const canonical = createChatOrcaSessionIdResolver()
  const bots = runtime.bots.list()
  // A record names its workspace as plain text.
  const botByHome = new Map<string, (typeof bots)[number]>(
    bots.map((bot) => [folderWorkspaceKey(bot.folderWorkspaceId), bot])
  )
  const db = runtime.getOrchestrationDb()
  const botOfChat = (sessionId: string) => {
    const home = store.getRecord(sessionId)?.location.workspaceId
    return home ? botByHome.get(home) : undefined
  }

  return (sessionId) => {
    const conversation = store.getConversation(sessionId)
    const record = store.getRecord(sessionId)
    if (
      !conversation ||
      !record ||
      clearedInto(conversation) !== null ||
      store.deletedChats.hasSession(sessionId) ||
      store.isSessionUnreadable(sessionId) ||
      (runtime.lookAround && isBotBackgroundRun(runtime.lookAround, record))
    ) {
      return { kind: 'none' }
    }
    if (sessionId.startsWith('bot-group-')) {
      return { kind: 'refused', why: 'It is a member of a group chat.' }
    }
    if (!structuredWorkerHostScope(record.location)) {
      return { kind: 'refused', why: 'It does not run on this computer.' }
    }
    const id = canonical(sessionId)
    const dispatch = tree.reader.dispatchOfSession(sessionId)
    const starter = dispatch ? readDispatchStarters(db, [dispatch.id]).get(dispatch.id) : undefined
    const actsFor = readBotConversationActsFor(runtime, id)
    const inHome = botByHome.get(record.location.workspaceId)
    const someoneElses =
      inHome?.shareViewer !== undefined ||
      (starter !== null && starter !== undefined && starter !== 'owner') ||
      bots.some((bot) => {
        const of = botHomeOfSession(bot, sessionId, canonical)
        return of !== null && of !== 'owner'
      }) ||
      // Whom the chat acts for: a teammate's, or an outsider's through a connected service.
      (actsFor !== undefined &&
        actsFor.actsFor.length > 0 &&
        (!actsForOwner(actsFor.actsFor) || chatWorkPerson(actsFor) !== 'owner'))
    if (someoneElses) {
      return { kind: 'other-person' }
    }
    const role = assistantRole(tree, sessionId)
    const home = bots.some((bot) => botHomeOfSession(bot, sessionId, canonical) === 'owner')
    const task = dispatch
      ? db.getTask(db.getDispatchContextById(dispatch.id)?.task_id ?? '')
      : undefined
    const bot =
      inHome ??
      (dispatch?.creator_orca_session_id ? botOfChat(dispatch.creator_orca_session_id) : undefined)
    return {
      kind: 'owners',
      chat: {
        sessionId,
        id,
        name:
          record.conversationName ??
          task?.task_title ??
          task?.display_name ??
          (role === 'assistant' ? 'Assistant' : home ? 'Home' : 'Unnamed chat'),
        bot: bot?.name ?? null,
        kind:
          role === 'assistant' || role === 'instance'
            ? role
            : dispatch
              ? 'worker'
              : home
                ? 'home'
                : 'chat',
        record
      }
    }
  }
}

/** Every chat that is open: in a tab, or live in the background. A closed chat is not. */
export function openChatIds(host: StructuredAgentSessionHost): Set<string> {
  const { store } = host.deps
  return new Set([...store.listVisibleSessionIds(), ...store.listBackgroundSessionIds()])
}
