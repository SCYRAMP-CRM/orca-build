// Sends the Assistant's notices (step 8 of the plan): done, stopped, stuck, could not start. A worker
// or item that needs the owner already has its own notice (the worker chat's "needs input", the
// item's question), so the Assistant keeps only the count on its row and does not tell it twice.
import { chatPaneKey } from '../../../shared/agent-session/view/structured-agent-session-projection'
import {
  type AssistantAlertKind,
  type FinishedItem,
  foldAlerts,
  newAlerts
} from '../../../shared/bots/assistant-alerts'
import { folderWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { readAssistantSettings } from '../bot-assistant-settings'
import { readAssistantLive } from '../bot-assistant-live-read'
import { runtimeBotOwnerNotice } from '../bot-could-not-finish'
import {
  type AssistantQueueEntry,
  readAssistantBook,
  readAssistantQueue,
  updateAssistantBook
} from './assistant-book'
import { isLeadBotName } from '../../../shared/bots/bot-assistant'

const KINDS = new Set<AssistantAlertKind>(['done', 'stopped', 'stuck', 'could_not_start'])
const FINISHED_READ = 40

function leadBot(runtime: OrcaRuntimeService) {
  return runtime.bots
    .list()
    .find((bot) => !bot.shareViewer && isLeadBotName(bot.name) && bot.assistantChat)
}

async function finishedItems(
  runtime: OrcaRuntimeService,
  assistantChatId: string
): Promise<FinishedItem[]> {
  const store = runtime.botItems.store()
  const jobs = new Set(readAssistantBook().jobs.map((job) => job.itemUid))
  const found: FinishedItem[] = []
  for (const bot of runtime.bots
    .list()
    .filter((entry) => !entry.shareViewer)
    .slice(0, 16)) {
    const { items } = await store.list({ botId: bot.id, statuses: ['done'], limit: FINISHED_READ })
    for (const view of await runtime.botItems.views(items, true)) {
      if (view.chat.id === assistantChatId || jobs.has(view.uid)) {
        found.push({ uid: view.uid, number: view.number, title: view.title })
      }
    }
  }
  return found
}

function told(keys: readonly string[], at = Date.now()): void {
  updateAssistantBook((book) => {
    for (const key of keys) {
      if (!book.alerted.some((entry) => entry.key === key)) {
        book.alerted.push({ key, at })
      }
    }
  })
}

let running = false

/** One round: marks what is present as told the first time after the switch is turned on, then tells
 *  what is new. Never throws. */
export async function runAssistantAlerts(runtime: OrcaRuntimeService): Promise<void> {
  if (running || !readAssistantSettings().enabled) {
    return
  }
  running = true
  try {
    const bot = leadBot(runtime)
    const place = bot?.assistantChat
    if (!bot || !place) {
      return
    }
    const live = await readAssistantLive(runtime, bot, readAssistantQueue())
    const finished = await finishedItems(runtime, place.sessionId)
    const book = readAssistantBook()
    const alreadyTold = new Set(book.alerted.map((entry) => entry.key))
    const everything = newAlerts({ rows: live.rows, finished, told: alreadyTold })
    if (book.armedAt === null) {
      // Switching on is silent: what is present now counts as told.
      told(everything.map((alert) => alert.key))
      updateAssistantBook((next) => {
        next.armedAt = Date.now()
      })
      return
    }
    const notice = foldAlerts(everything.filter((alert) => KINDS.has(alert.kind)))
    if (!notice) {
      return
    }
    // Marked first: a notice is told once, even if the next round starts before this one ends.
    told(notice.keys)
    runtimeBotOwnerNotice(runtime).notify({
      id: `assistant:${notice.keys[0]}`,
      title: notice.title,
      body: notice.body,
      worktreeId: folderWorkspaceKey(place.folderWorkspaceId),
      paneKey: chatPaneKey(place.sessionId)
    })
  } catch (error) {
    console.warn('[assistant] alerts could not run', error)
  } finally {
    running = false
  }
}

/** A start in line was given up: the owner hears of it once. */
export function alertCouldNotStart(runtime: OrcaRuntimeService, entry: AssistantQueueEntry): void {
  const place = leadBot(runtime)?.assistantChat
  const key = `start:${entry.id}:could_not_start`
  if (!place || readAssistantBook().alerted.some((alerted) => alerted.key === key)) {
    return
  }
  told([key])
  runtimeBotOwnerNotice(runtime).notify({
    id: `assistant:${key}`,
    title: 'Assistant',
    body: `${entry.title.slice(0, 70)} could not be started`,
    worktreeId: folderWorkspaceKey(place.folderWorkspaceId),
    paneKey: chatPaneKey(place.sessionId)
  })
}

/** Switching the Assistant off means the next switch-on is silent again. */
export function disarmAssistantAlerts(): void {
  updateAssistantBook((book) => {
    book.armedAt = null
  })
}
