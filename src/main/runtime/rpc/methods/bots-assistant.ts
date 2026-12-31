// `bots.assistant*`: the Assistant chat and what it shows. The chat's own tools come in through
// `bots.assistant.tool`, which refuses any caller that is not that chat; the owner's presses on its
// list come in through `bots.assistant.act`.
import { lazyChatRoot } from '../../../bots/assistant/assistant-session-root'
import {
  AssistantAct,
  AssistantOpen,
  AssistantSettingsParams,
  AssistantToolCall
} from '../../../../shared/rpc-contract/bots-assistant-params'
import { isBotAssistantSession } from '../../../../shared/bots/bot-assistant'
import type { Bot } from '../../../../shared/bot-types'
import { botForAssistant, openBotAssistantChat } from '../../../bots/bot-assistant-chat'
import {
  assistantDecide,
  markOwnerMessageUsed,
  ownerWordsForAnswer
} from '../../../bots/assistant/assistant-decide'
import {
  disarmAssistantAlerts,
  runAssistantAlerts
} from '../../../bots/assistant/assistant-alerts-run'
import {
  drainAssistantQueueOnce,
  startAssistantQueueTimers
} from '../../../bots/assistant/assistant-queue-drain'
import { giveEdges, instanceEdges } from '../../../bots/assistant/assistant-instances-host'
import { giveJob, listInstances, newInstance } from '../../../bots/assistant/assistant-instances'
import { changeChatAccessForOwner } from '../../../bots/assistant/assistant-chat-access-gate'
import { listAssistantChats } from '../../../bots/assistant/assistant-chat-access'
import { assistantUndo } from '../../../bots/assistant/assistant-undo'
import { readAssistantLive } from '../../../bots/bot-assistant-live-read'
import { readAssistantQueue } from '../../../bots/assistant/assistant-book'
import { readAssistantSettings, writeAssistantSettings } from '../../../bots/bot-assistant-settings'
import { sessionCallerOf } from '../../orchestration/addressing/orchestration-caller-identity'
import type { OrcaRuntimeService } from '../../orca-runtime'
import { defineMethod, InvalidArgumentError, type RpcContext } from '../core'
import { resolveItem } from './bots-items-write-support'

/** The bot whose Assistant is calling: its session, named by the call itself and checked against the
 *  caller Orca resolved, never by what the model says. */
function assistantCaller(context: RpcContext, callerSessionId: string): Bot {
  const { runtime, caller, pairedDeviceId } = context
  const session = sessionCallerOf(context.orchestrationCaller)?.sessionId
  if (
    pairedDeviceId !== undefined ||
    caller?.kind !== 'local-cli' ||
    !session ||
    session !== callerSessionId
  ) {
    throw new InvalidArgumentError('Only the Assistant chat calls this.')
  }
  runtime.bots.assertEnabled()
  const bot = runtime.bots
    .list()
    .find((entry) => isBotAssistantSession(entry, session, lazyChatRoot()))
  if (!bot) {
    throw new InvalidArgumentError('Only the Assistant chat calls this.')
  }
  return bot
}

async function liveOf(runtime: OrcaRuntimeService, bot: Bot) {
  return readAssistantLive(runtime, bot, readAssistantQueue())
}

/** The item must be one of the owner's own bots'. */
async function ownedItem(runtime: OrcaRuntimeService, itemRef: string) {
  const store = runtime.botItems.store()
  const record = await resolveItem(store, itemRef)
  if (!runtime.bots.list().some((bot) => bot.id === record.ownerBotId && !bot.shareViewer)) {
    throw new InvalidArgumentError('That item is not one of your bots’.')
  }
  return { store, record }
}

async function answer(
  runtime: OrcaRuntimeService,
  input: { item: string; text: string; option?: string | undefined }
) {
  const { store, record } = await ownedItem(runtime, input.item)
  if (record.status !== 'needs_you') {
    throw new InvalidArgumentError(`Item ${record.number} is not waiting on an answer.`)
  }
  const text =
    input.option && !input.text.includes(input.option)
      ? `${input.option}\n${input.text}`
      : input.text
  const eventId = await store.ownerComment(record.uid, text, { kind: 'owner' })
  runtime.botItems.changed([record])
  void runtime.botItems
    .sendOwedMail()
    .catch((error: unknown) => console.warn('[assistant] mailing an answer failed', error))
  return { answered: true, item: record.number, eventId: eventId === null ? null : String(eventId) }
}

/** The tool's answer: the owner's own newest message in the Assistant chat, as they wrote it, never
 *  words the model supplies. Newer than the question and not used before. */
async function answerFromOwnWords(
  runtime: OrcaRuntimeService,
  bot: Bot,
  input: { item: string; option?: string | undefined }
) {
  const { record } = await ownedItem(runtime, input.item)
  const sessionId = bot.assistantChat?.sessionId
  if (!sessionId || record.status !== 'needs_you') {
    throw new InvalidArgumentError(`Item ${record.number} is not waiting on an answer.`)
  }
  const words = await ownerWordsForAnswer(runtime, sessionId, record.lastActivityAt ?? 0)
  if (!words.ok) {
    throw new InvalidArgumentError(words.say)
  }
  markOwnerMessageUsed(words.messageId)
  return answer(runtime, { item: input.item, text: words.text, option: input.option })
}

/** Undo, for the tool and the button alike: takes a waiting start out of the line or stops what runs
 *  for the item, then puts it back to Planned. Deletes no files. */
async function undoWork(runtime: OrcaRuntimeService, bot: Bot, input: { item: string }) {
  const { store, record } = await ownedItem(runtime, input.item)
  const [view] = await runtime.botItems.views([record], true)
  if (!view) {
    throw new InvalidArgumentError('That item cannot be read now.')
  }
  const result = await assistantUndo(runtime, {
    item: view,
    assistantChatId: bot.assistantChat?.sessionId ?? '',
    putBack: async () => {
      await store.ownerStatus(
        { uids: [record.uid], to: 'planned', comment: 'Undone from the Assistant.' },
        { kind: 'owner' }
      )
      runtime.botItems.changed([record])
    }
  }).catch((error: unknown) => {
    throw new InvalidArgumentError(error instanceof Error ? error.message : 'Undo failed.')
  })
  return result
}

export const BOT_ASSISTANT_METHODS = [
  defineMethod({
    name: 'bots.assistantChat',
    permission: 'workspace',
    share: 'not-shared',
    params: AssistantOpen,
    handler: async (params, { runtime }) => openBotAssistantChat(runtime, params.botId)
  }),
  defineMethod({
    name: 'bots.assistant.settings',
    permission: 'workspace',
    share: 'not-shared',
    params: AssistantSettingsParams,
    handler: (params, { runtime }) => {
      if (params.enabled === undefined && params.maxWorkers === undefined) {
        return readAssistantSettings()
      }
      const saved = writeAssistantSettings({
        ...(params.enabled === undefined ? {} : { enabled: params.enabled }),
        ...(params.maxWorkers === undefined ? {} : { maxWorkers: params.maxWorkers })
      })
      if (params.enabled === false) {
        disarmAssistantAlerts()
      }
      // A raised limit (or the switch turned on) may let waiting starts go, and arms the alerts.
      startAssistantQueueTimers(runtime)
      void drainAssistantQueueOnce(runtime)
      void runAssistantAlerts(runtime)
      return saved
    }
  }),
  defineMethod({
    name: 'bots.assistant.live',
    permission: 'workspace',
    share: 'not-shared',
    params: AssistantOpen,
    handler: async (params, { runtime }) => liveOf(runtime, botForAssistant(runtime, params.botId))
  }),
  defineMethod({
    name: 'bots.assistant.act',
    permission: 'workspace',
    share: 'not-shared',
    params: AssistantAct,
    handler: async (params, { runtime }) => {
      botForAssistant(runtime, params.botId)
      return params.operation === 'undo'
        ? undoWork(runtime, botForAssistant(runtime, params.botId), params)
        : answer(runtime, params)
    }
  }),
  defineMethod({
    name: 'bots.assistant.tool',
    permission: 'workspace',
    share: 'not-shared',
    params: AssistantToolCall,
    handler: async (params, context) => {
      const bot = assistantCaller(context, params.callerSessionId)
      switch (params.operation) {
        case 'live':
          return liveOf(context.runtime, bot)
        case 'answer':
          return answerFromOwnWords(context.runtime, bot, params)
        case 'instances':
          return { instances: await listInstances(instanceEdges(context)) }
        case 'new_instance':
          return newInstance(instanceEdges(context), params)
        case 'give':
          return giveJob(giveEdges(context, bot.assistantChat?.sessionId ?? ''), params)
        case 'decide':
          return assistantDecide(
            context.runtime,
            {
              runtime: context.runtime,
              ...(context.orchestrationCaller
                ? { orchestrationCaller: context.orchestrationCaller }
                : {})
            },
            bot.assistantChat?.sessionId ?? '',
            params
          )
        case 'undo':
          return undoWork(context.runtime, bot, params)
        case 'chats':
          return listAssistantChats(context.runtime)
        case 'chat_access':
          return changeChatAccessForOwner(context.runtime, params)
      }
    }
  })
]
