// The real edges of the Assistant's instances (step 9): the Agents service makes and lists Homes, the
// item store holds the jobs, and a handoff goes to the instance's chat as the Assistant.
import { randomUUID } from 'node:crypto'
import { isLeadBotName } from '../../../shared/bots/bot-assistant'
import { homeDisplayName } from '../../../shared/agents/home-prefix'
import type { Bot } from '../../../shared/bot-types'
import type { RpcContext } from '../../runtime/rpc/core'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { botChatAddress } from '../../runtime/rpc/methods/orchestration/messaging/bot-chat-address'
import { sendItemRequest } from '../../runtime/rpc/methods/bots-items-add'
import { resolveItem } from '../../runtime/rpc/methods/bots-items-write-support'
import { run } from '../../runtime/rpc/methods/agents/agents-method-support'
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { assistantJobsHeld } from '../bot-assistant-settings'
import { readAssistantBook, updateAssistantBook } from './assistant-book'
import { setChatPermissionMode } from './assistant-job-permissions'
import { requireHoldBeforeJob } from './assistant-hold-host'
import type { GiveEdges, HomeRow, InstanceEdges } from './assistant-instances'

const instanceStore = { book: readAssistantBook, updateBook: updateAssistantBook }

/** The Lead Bot of the owner, whose Assistant this is. */
function leadOf(runtime: OrcaRuntimeService): Bot {
  const bot = runtime.bots.list().find((entry) => !entry.shareViewer && isLeadBotName(entry.name))
  if (!bot) {
    throw new Error('There is no Lead Bot here.')
  }
  return bot
}

async function homesOf(context: RpcContext, bot: Bot): Promise<HomeRow[]> {
  try {
    return await agentsHomes(context, bot)
  } catch {
    // No Agents account here: the bot's own Home is the one Home there is.
    return bot.chatSessionId
      ? [{ sessionId: bot.chatSessionId, ordinal: 1, main: true, name: 'Home' }]
      : []
  }
}

async function agentsHomes(context: RpcContext, bot: Bot): Promise<HomeRow[]> {
  return run(context, async (service, actor) => {
    const rows: HomeRow[] = []
    let cursor: string | undefined
    for (let page = 0; page < 5; page += 1) {
      const result = await service.listChats(actor, {
        instanceId: bot.id,
        role: 'home',
        limit: 100,
        ...(cursor ? { cursor } : {})
      })
      for (const chat of result.items) {
        if (chat.role === 'home' && chat.persisted) {
          rows.push({
            sessionId: chat.chatId,
            ordinal: chat.ordinal,
            main: chat.main,
            name: homeDisplayName(chat.homeDisplay, `Home ${chat.ordinal}`)
          })
        }
      }
      cursor = result.nextCursor ?? undefined
      if (!cursor) {
        break
      }
    }
    return rows
  })
}

export function instanceEdges(context: RpcContext): InstanceEdges {
  const { runtime } = context
  const bot = leadOf(runtime)
  return {
    homes: () => homesOf(context, bot),
    ...instanceStore,
    itemOpen: async (uid) => {
      const record = await runtime.botItems.store().get(uid)
      return Boolean(record && record.status !== 'done' && record.status !== 'canceled')
    },
    addHome: async (name) =>
      run(context, async (service, actor) => {
        await runtime.ensureStructuredAgentSessionHost()
        const opened = await service.addHome(actor, {
          instanceId: bot.id,
          primaryChatId: bot.chatSessionId ?? '',
          primaryFolderId: bot.folderWorkspaceId,
          engine: bot.agent,
          expectedUserId: actor.userId,
          expectedOrganizationId: actor.orgId,
          requestKey: `assistant-instance:${randomUUID()}`
        })
        // A chat the Assistant makes starts like its jobs do: in Full access.
        const host = getStructuredAgentSessionHost()
        if (host && !assistantJobsHeld()) {
          try {
            await setChatPermissionMode(host.deps.store, opened.chatId, 'full-access')
          } catch (error) {
            console.warn('[assistant] a new instance keeps its Home mode', opened.chatId, error)
          }
        }
        await service.setHomePrefix(actor, {
          instanceId: bot.id,
          chatId: opened.chatId,
          prefix: name
        })
        runtime.notifyBotsChanged({ botIds: [bot.id], kinds: ['chats'] })
        return {
          sessionId: opened.chatId,
          ordinal: opened.ordinal,
          main: false,
          name: homeDisplayName({ ordinal: opened.ordinal, prefix: name }, `Home ${opened.ordinal}`)
        }
      })
  }
}

export function giveEdges(context: RpcContext, assistantSessionId: string): GiveEdges {
  const { runtime } = context
  const bot = leadOf(runtime)
  return {
    homes: () => homesOf(context, bot),
    ...instanceStore,
    openItem: async (ref) => {
      const store = runtime.botItems.store()
      const record = await resolveItem(store, ref)
      const [view] = await runtime.botItems.views([record], true)
      if (!view || view.owner.botId !== bot.id) {
        throw new Error('That item is not one of the Lead Bot’s.')
      }
      if (view.status === 'done' || view.status === 'canceled') {
        throw new Error(`Item ${record.number} is already closed.`)
      }
      if (view.chat.id !== assistantSessionId) {
        throw new Error('Only an item in the Assistant’s own chat can be given to an instance.')
      }
      return {
        uid: record.uid,
        number: record.number,
        title: view.title,
        doneMeans: view.doneMeans?.trim() || 'the request is met and checked'
      }
    },
    setWorking: async (uid, note) => {
      await runtime.botItems
        .store()
        .ownerStatus({ uids: [uid], to: 'working', comment: note }, { kind: 'owner' })
    },
    needsHold: (sessionId) => {
      requireHoldBeforeJob(sessionId)
    },
    handOver: async (instanceSessionId, subject, body, itemUid, deliveryId) => {
      const to = await botChatAddress(runtime, `bot:${bot.name}`, instanceSessionId)
      const messageId = `msg_assistant_give_${itemUid.replaceAll('-', '')}_${deliveryId}`
      if (runtime.getOrchestrationDb().getMessageById(messageId)?.to_handle === to) {
        return
      }
      const sent = await sendItemRequest(context, {
        type: 'handoff',
        to,
        messageId,
        subject,
        body,
        chatPicked: true
      })
      sent.nudge()
    }
  }
}
