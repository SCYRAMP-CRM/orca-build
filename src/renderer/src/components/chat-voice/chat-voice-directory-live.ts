// The directory as the page has it right now, and the one thing the page does for the voice: open a chat.
// Only loaded once a talk is running.
import { readBots, subscribeToBotCatalog } from '@/lib/bot-catalog'
import { botTarget, ownBotHost } from '@/lib/bot-hosts'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { openBotChatTabIn } from '../bots/bot-floor-chat-open'
import { openWorkspaceChatRow } from '../bots/bot-session-open'
import { peekBotChatTree, watchBotChatTree } from '../bots/use-bot-chat-tree'
import { structuredAgentSessionTabId } from '../../../../shared/agent-session/view/structured-agent-session-projection'
import {
  folderIdOfSelector,
  folderWorkspaceKey
} from '../../../../shared/workspace/identity/workspace-scope'
import type { ChatVoiceChat } from './chat-voice-commands'
import { chatVoiceKey } from './chat-voice-key'
import { assistantVoiceChat, describeVoiceChat, type VoiceListedChat } from './chat-voice-directory'

const MAX_LISTED = 60

// The Assistant's switch, read when a talk starts following the chats.
let assistantOn = false

export function listVoiceChats(): VoiceListedChat[] {
  const listed: VoiceListedChat[] = []
  for (const bot of readBots()) {
    if (bot.paused) {
      continue
    }
    const tree = peekBotChatTree(bot)
    const assistant = assistantOn
      ? assistantVoiceChat(bot, (sessionId) => chatVoiceKey({ sessionId, target: botTarget(bot) }))
      : null
    if (assistant) {
      listed.push(assistant)
    }
    for (const chat of tree?.chats ?? []) {
      const entry = describeVoiceChat(bot, chat, (sessionId) =>
        chatVoiceKey({ sessionId, target: botTarget(bot) })
      )
      if (entry) {
        listed.push(entry)
      }
    }
  }
  return listed.slice(0, MAX_LISTED)
}

/** Calls `listener` when a title or a state may have changed; holds each Agent's chat read meanwhile. */
export function watchVoiceChats(listener: () => void): () => void {
  const stops = new Map<string, () => void>()
  const follow = (): void => {
    const live = new Set<string>()
    for (const bot of readBots()) {
      const id = `${bot.hostId}|${bot.id}`
      live.add(id)
      if (!stops.has(id) && !bot.paused) {
        stops.set(id, watchBotChatTree(bot, listener))
      }
    }
    for (const [id, stop] of stops) {
      if (!live.has(id)) {
        stop()
        stops.delete(id)
      }
    }
    listener()
  }
  const unsubscribe = subscribeToBotCatalog(follow)
  follow()
  void callRuntimeRpc<{ enabled?: boolean }>(ownBotHost().target, 'bots.assistant.settings', {})
    .then((settings) => {
      assistantOn = settings.enabled === true
      listener()
    })
    .catch(() => {
      assistantOn = false
    })
  return () => {
    unsubscribe()
    for (const stop of stops.values()) {
      stop()
    }
    stops.clear()
  }
}

/** Shows the chat in the page, the way the sidebar does, and says which chat the talk now follows. */
export function openVoiceChat(
  entry: Pick<VoiceListedChat, 'sessionId' | 'hostId' | 'botId' | 'label'>
): ChatVoiceChat | null {
  // An agent's id is its own; the computer it is on may be named differently here than on the computer that listed it.
  const bot = readBots().find((b) => b.id === entry.botId)
  const chat = bot
    ? peekBotChatTree(bot)?.chats.find((c) => (c.liveSessionId ?? c.chatId) === entry.sessionId)
    : undefined
  const place = bot?.assistantChat?.sessionId === entry.sessionId ? bot.assistantChat : undefined
  if (bot && place) {
    void openBotChatTabIn(bot, place.sessionId, place.folderWorkspaceId)
    return {
      sessionId: entry.sessionId,
      target: botTarget(bot),
      agent: bot.agent,
      title: entry.label,
      tabId: structuredAgentSessionTabId(entry.sessionId),
      worktreeId: folderWorkspaceKey(place.folderWorkspaceId)
    }
  }
  if (!bot || !chat) {
    return null
  }
  openWorkspaceChatRow(bot, chat)
  const folder = chat.agentChat?.workspaceId
    ? folderIdOfSelector(chat.agentChat.workspaceId)
    : undefined
  return {
    sessionId: entry.sessionId,
    target: botTarget(bot),
    agent: bot.chatAgent ?? bot.agent,
    title: entry.label,
    tabId: structuredAgentSessionTabId(entry.sessionId),
    worktreeId: folderWorkspaceKey(folder ?? bot.folderWorkspaceId)
  }
}
