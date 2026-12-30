// Reads the Assistant's live list from Orca's own records and hands it to the pure builder.
import type { Bot } from '../../shared/bot-types'
import type { AssistantLive } from '../../shared/bots/bot-assistant-live'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { readAssistantSettings } from './bot-assistant-settings'
import { readAssistantBook } from './assistant/assistant-book'
import { goneInstances, readLiveChats } from './assistant/assistant-chats'
import { readDispatchStarters } from '../runtime/orchestration/db/dispatch-context/dispatch-starters'
import { workerActivity } from './assistant/assistant-activity'
import { type AssistantHoldRecord, readOpenHolds } from './assistant/assistant-holds'
import { botTurns } from './bot-automation-sessions'
import {
  type AssignedInstance,
  type AssistantQueuedStart,
  buildAssistantLive
} from './bot-assistant-live'

/** Who has each given item, and whether that instance's Home still exists. */
function instanceNames(gone: ReadonlySet<string>): Map<string, AssignedInstance> {
  const book = readAssistantBook()
  return new Map(
    book.jobs.flatMap((job) => {
      const name = book.instances.find((entry) => entry.sessionId === job.instanceSessionId)?.name
      return name
        ? [
            [
              job.itemUid,
              {
                name,
                gone: gone.has(job.instanceSessionId),
                assignedAt: job.at,
                running: botTurns.running(job.instanceSessionId),
                pending: !!job.pendingDelivery
              }
            ] as const
          ]
        : []
    })
  )
}

const ITEM_STATUSES = ['needs_you', 'working', 'waiting'] as const
const ITEMS_PER_STATUS = 40
const BOTS_READ = 16

/** The owner's bots whose work this list shows: every bot of theirs on this computer. */
function ownersBots(runtime: OrcaRuntimeService): Bot[] {
  return runtime.bots
    .list()
    .filter((bot) => !bot.shareViewer)
    .slice(0, BOTS_READ)
}

export async function readAssistantLive(
  runtime: OrcaRuntimeService,
  bot: Bot,
  queued: readonly AssistantQueuedStart[],
  now = Date.now()
): Promise<AssistantLive> {
  const bots = ownersBots(runtime)
  const store = runtime.botItems.store()
  const reads = await Promise.all(
    bots.map(async (entry) => {
      const [workers, ...lists] = await Promise.all([
        runtime.botWork.listActive(entry.id),
        ...ITEM_STATUSES.map((status) =>
          store.list({ botId: entry.id, statuses: [status], limit: ITEMS_PER_STATUS })
        )
      ])
      const records = lists.flatMap((list) => list.items)
      return {
        workers: workers.map((worker) => ({ ...worker, botId: entry.id, botName: entry.name })),
        items: await runtime.botItems.views(records, true)
      }
    })
  )
  // Work of other people is counted, never listed (step 10): items made for a teammate, workers a
  // teammate started, and a worker Orca cannot place.
  const starters = readDispatchStarters(
    runtime.getOrchestrationDb(),
    reads.flatMap((read) => read.workers.map((worker) => worker.dispatchId))
  )
  let others = 0
  const ownWorker = (worker: { dispatchId: string }): boolean => {
    const known = starters.has(worker.dispatchId)
    const starter = starters.get(worker.dispatchId)
    const own = known && (starter === null || starter === undefined || starter === 'owner')
    others += own ? 0 : 1
    return own
  }
  const workers = reads.flatMap((read) => read.workers).filter(ownWorker)
  const ownItems = reads
    .flatMap((read) => read.items)
    .filter((item) => {
      const mine = !item.people || item.people.length === 0
      others += mine ? 0 : 1
      return mine
    })
  const waitingChats = new Set(
    ownItems.filter((item) => item.status === 'needs_you').map((item) => item.chat.id)
  )
  const seen = await readLiveChats(runtime, bots, waitingChats)
  others += seen.hidden
  const settings = readAssistantSettings()
  let openHolds: AssistantHoldRecord[] = []
  try {
    openHolds = readOpenHolds(runtime)
  } catch (error) {
    console.warn('[assistant] could not read the open holds', error)
  }
  return buildAssistantLive({
    items: ownItems,
    workers,
    botId: bot.id,
    assistantChatId: bot.assistantChat?.sessionId ?? null,
    queued,
    holds: openHolds,
    activity: workerActivity(runtime, workers),
    running: workers.filter((worker) => worker.state === 'working').length,
    maxWorkers: settings.maxWorkers,
    now,
    chats: seen.chats,
    instanceOfItem: instanceNames(await goneInstances(runtime)),
    others
  })
}
