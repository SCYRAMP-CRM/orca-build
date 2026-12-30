// Undo, one call on the server (step 7 of the plan): the tool and the button both come here. It takes
// a waiting start out of the line, or stops every live worker of the item (and their helpers), and
// then puts the item back to Planned. It deletes no files; the answer says where they are. Only for
// items of the Assistant's tree, and pressed twice it does no harm.
import { type BotItem, isLiveBotItemWorker } from '../../../shared/bots/bot-items'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { stopWorkerAndHelpers } from '../../runtime/rpc/methods/orchestration/worker/worker-stop'
import { dequeueAssistantStart, readAssistantBook, updateAssistantBook } from './assistant-book'

export type UndoResult = {
  item: number
  /** `planned`: back to Planned. `in_progress`: a worker did not stop, so the item was left alone. */
  status: 'planned' | 'in_progress'
  removedFromLine: number
  stopped: string[]
  notStopped: string[]
  /** Where the files of what ran stay; nothing was deleted. */
  filesStay: string | null
  say: string
}

type StopOne = (dispatchId: string) => Promise<{ state: string }>

type UndoDeps = {
  /** The item as the lists show it, and the Assistant chat it must belong to. */
  item: BotItem
  assistantChatId: string
  /** Puts the item back to Planned. */
  putBack: () => void | Promise<void>
  stop?: StopOne
  workspaceOf?: (dispatchId: string) => string | null
}

const dispatchRefs = (item: BotItem): string[] =>
  item.links.flatMap((link) =>
    link.kind === 'dispatch' && isLiveBotItemWorker(link.state) ? [link.latest ?? link.ref] : []
  )

/** The logic, with its edges (stop, put back) given, so it can be tested without a server. */
export async function undoItem(deps: UndoDeps): Promise<UndoResult> {
  const { item } = deps
  const book = readAssistantBook()
  const inTree =
    item.chat.id === deps.assistantChatId || book.jobs.some((job) => job.itemUid === item.uid)
  if (!inTree) {
    throw new Error('That item is not part of the Assistant’s own work.')
  }
  let removedFromLine = 0
  for (const entry of book.queue.filter((queued) => queued.itemUid === item.uid)) {
    if (dequeueAssistantStart(entry.id)) {
      removedFromLine += 1
    }
  }
  const stopped: string[] = []
  const notStopped: string[] = []
  const workspaces: string[] = []
  for (const dispatchId of removedFromLine > 0 ? [] : dispatchRefs(item)) {
    try {
      const receipt = await (deps.stop ?? (async () => ({ state: 'unknown' })))(dispatchId)
      ;(receipt.state === 'stopped' ? stopped : notStopped).push(dispatchId)
      const place = deps.workspaceOf?.(dispatchId)
      if (place) {
        workspaces.push(place)
      }
    } catch {
      notStopped.push(dispatchId)
    }
  }
  const filesStay = workspaces.length > 0 ? [...new Set(workspaces)].join(', ') : null
  if (notStopped.length > 0) {
    return {
      item: item.number,
      status: 'in_progress',
      removedFromLine,
      stopped,
      notStopped,
      filesStay,
      say: `A worker did not stop, so item ${item.number} stays in progress. Try again in a moment.`
    }
  }
  await deps.putBack()
  // The job given to an instance ends with the undo.
  updateAssistantBook((next) => {
    next.jobs = next.jobs.filter((job) => job.itemUid !== item.uid)
  })
  const parts = [`Item ${item.number} is back to Planned.`]
  if (removedFromLine > 0) {
    parts.push('Its start was waiting in line and is removed.')
  }
  if (stopped.length > 0) {
    parts.push(`Stopped ${stopped.length} worker${stopped.length > 1 ? 's' : ''}.`)
  }
  if (filesStay) {
    parts.push(`No files were deleted; they stay in ${filesStay}.`)
  }
  return {
    item: item.number,
    status: 'planned',
    removedFromLine,
    stopped,
    notStopped,
    filesStay,
    say: parts.join(' ')
  }
}

/** The server's Undo for an item: reads the item, stops what runs, puts it back. */
export async function assistantUndo(
  runtime: OrcaRuntimeService,
  input: { item: BotItem; assistantChatId: string; putBack: () => void | Promise<void> }
): Promise<UndoResult> {
  const summaries = new Map<string, string>()
  try {
    for (const bot of runtime.bots.list().filter((entry) => !entry.shareViewer)) {
      for (const worker of await runtime.botWork.listActive(bot.id)) {
        if (worker.workspace) {
          summaries.set(worker.dispatchId, worker.workspace)
        }
      }
    }
  } catch {
    // The folder is a courtesy in the answer; the stop does not wait on it.
  }
  return undoItem({
    ...input,
    stop: (dispatchId) => stopWorkerAndHelpers(runtime, dispatchId, undefined),
    workspaceOf: (dispatchId) => summaries.get(dispatchId) ?? null
  })
}
