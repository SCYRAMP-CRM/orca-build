// The chats the voice may talk to, as one list: what the sidebar already holds for each Agent (no extra reading but
// the one the sidebar makes). Titles and states only; nothing a chat says. The service matches spoken names to it.
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import { homeNumber } from '../../../../shared/agents/home-prefix'
import { BOT_ASSISTANT_CHAT_NAME, isLeadBotName } from '../../../../shared/bots/bot-assistant'

export type VoiceListedChat = {
  key: string
  label: string
  title: string
  /** The agent (bot) the chat belongs to, by name; absent for a chat that is not an agent's. */
  agent?: string
  kind: 'home' | 'lead' | 'floor' | 'chat' | 'assistant'
  number?: number
  /** The owner's own name for a Home chat, the part in brackets. */
  name?: string
  main?: boolean
  floor?: string
  state: 'working' | 'needs you' | 'idle'
  sessionId: string
  hostId: string
  botId: string
  workspaceId?: string
  floorId?: string
}

function stateOf(chat: BotChatTreeChat): VoiceListedChat['state'] {
  if (chat.live === 'needs-you' || chat.running.some((worker) => worker.state === 'needs-you')) {
    return 'needs you'
  }
  return chat.live === 'replying' || chat.runningTotal > 0 ? 'working' : 'idle'
}

/** The Assistant's row. The chat tree leaves it out, so it is listed from
 *  the bot's record; the caller adds it only while the Assistant's switch is on. */
export function assistantVoiceChat(
  bot: {
    hostId: string
    id: string
    name?: string
    agent?: string
    assistantChat?: { sessionId: string } | null
    shareViewer?: unknown
  },
  keyOf: (sessionId: string) => string
): VoiceListedChat | null {
  const sessionId = bot.assistantChat?.sessionId
  if (!sessionId || !isLeadBotName(bot.name ?? '') || bot.shareViewer || bot.agent !== 'claude') {
    return null
  }
  return {
    key: keyOf(sessionId),
    sessionId,
    hostId: bot.hostId,
    botId: bot.id,
    agent: bot.name?.trim(),
    kind: 'assistant',
    title: BOT_ASSISTANT_CHAT_NAME,
    label: BOT_ASSISTANT_CHAT_NAME,
    state: 'idle'
  }
}

/** One tree chat as a listed chat, or null for what the voice never goes to (closed, runs, other people's, workers). */
export function describeVoiceChat(
  bot: { hostId: string; id: string; name?: string },
  chat: BotChatTreeChat,
  keyOf: (sessionId: string) => string
): VoiceListedChat | null {
  const source = chat.agentChat
  if (chat.closed || chat.run || chat.homeOf || source?.role === 'worker') {
    return null
  }
  const sessionId = chat.liveSessionId ?? chat.chatId
  const agent = bot.name?.trim() || undefined
  // Two agents both have a "Home 1": the agent's name goes first, in what is matched and in what is said.
  const withAgent = (text: string): string => (agent ? `${agent}, ${text}` : text)
  const base = {
    ...(agent ? { agent } : {}),
    key: keyOf(sessionId),
    sessionId,
    hostId: bot.hostId,
    botId: bot.id,
    state: stateOf(chat),
    ...(source?.workspaceId ? { workspaceId: source.workspaceId } : {}),
    ...(source?.floorId ? { floorId: source.floorId } : {})
  }
  // An agent's one Home chat, before it has numbered Homes: it carries no Agents record, only its origin, and is Home 1.
  if (!source && chat.origin === 'home') {
    const name = chat.homeDisplay?.prefix ?? ''
    const number = homeNumber(chat.homeDisplay?.ordinal ?? 1)
    return {
      ...base,
      kind: 'home',
      number: chat.homeDisplay?.ordinal ?? 1,
      main: true,
      ...(name ? { name } : {}),
      title: number,
      label: withAgent(name ? `${number} (${name})` : number)
    }
  }
  if (source?.role === 'home' && !source.floorId) {
    const name = chat.homeDisplay?.prefix ?? ''
    const number = homeNumber(source.ordinal)
    return {
      ...base,
      kind: 'home',
      number: source.ordinal,
      main: source.main,
      ...(name ? { name } : {}),
      title: number,
      label: withAgent(name ? `${number} (${name})` : number)
    }
  }
  if (source?.role === 'lead' && source.floorId) {
    const prefix = source.floorName ? `${source.floorName} · ` : ''
    const title = source.main
      ? source.floorName || source.name
      : prefix && source.name.startsWith(prefix)
        ? source.name.slice(prefix.length)
        : source.name
    return {
      ...base,
      kind: 'floor',
      number: source.ordinal,
      main: source.main,
      ...(source.floorName ? { floor: source.floorName } : {}),
      title,
      label: title
    }
  }
  return { ...base, kind: 'chat', title: chat.title, label: chat.title }
}
