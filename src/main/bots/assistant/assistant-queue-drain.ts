// The Assistant's line (step 6 of the plan): starts held back by the limit are started, oldest
// first and one at a time, when a place frees up. It runs when a worker's record changes (at most
// once a second), when the limit is changed, 20 seconds after Orca starts, and then once a minute
// for as long as there is something to watch (a start in line, a job given out, a worker of the tree
// running); with none of those no timer is set at all. A restart loses and doubles nothing: the line is in assistant-book.json and an entry leaves it only
// when its start was made or given up.
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { buildSessionCaller } from '../../runtime/rpc/orchestration/callers/session-caller-build'
import { startWorker } from '../../runtime/rpc/methods/orchestration/worker/worker-start-method'
import { alertCouldNotStart, runAssistantAlerts } from './assistant-alerts-run'
import { assistantInUse } from './assistant-in-use'
import { readAssistantSettings } from '../bot-assistant-settings'
import {
  type AssistantQueueEntry,
  dequeueAssistantStart,
  readAssistantBook,
  readAssistantQueue,
  updateAssistantBook
} from './assistant-book'
import { activeTreeDispatchIds, assistantTreeContext } from './assistant-context'

export const MAX_START_TRIES = 3
const MIN_GAP_MS = 1000
const FIRST_RUN_MS = 20_000
const EVERY_MS = 60_000

type DrainRuntime = OrcaRuntimeService

export type DrainDeps = {
  /** The tree's open Dispatches now. */
  active: (runtime: DrainRuntime) => number
  /** Whether the item the entry was queued for is closed or gone. */
  itemClosed: (runtime: DrainRuntime, entry: AssistantQueueEntry) => Promise<boolean>
  /** Makes the start for the entry's caller; resolves when it was placed. */
  start: (runtime: DrainRuntime, entry: AssistantQueueEntry) => Promise<void>
  /** An entry given up after its last try: the item and the owner are told. */
  gaveUp: (runtime: DrainRuntime, entry: AssistantQueueEntry, error: unknown) => Promise<void>
}

const realDeps: DrainDeps = {
  active: (runtime) =>
    activeTreeDispatchIds(runtime.getOrchestrationDb(), assistantTreeContext(runtime)).length,
  itemClosed: async (runtime, entry) => {
    if (!entry.itemUid) {
      return false
    }
    try {
      const record = await runtime.botItems.store().get(entry.itemUid)
      return !record || record.status === 'done' || record.status === 'canceled'
    } catch {
      return false
    }
  },
  start: async (runtime, entry) => {
    const caller = await buildSessionCaller(
      runtime,
      entry.callerSessionId,
      'orchestration.workerStart'
    )
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the params are the ones startWorker received and validated when the start was put in line.
    await startWorker(entry.params as never, {
      runtime,
      orchestrationCaller: caller,
      assistantGate: 'passed'
    })
  },
  gaveUp: async (runtime, entry, error) => {
    console.warn(
      '[assistant] a start in line failed three times and was dropped',
      entry.title,
      error
    )
    alertCouldNotStart(runtime, entry)
    if (entry.itemUid) {
      await runtime.botItems
        .store()
        .ownerComment(
          entry.itemUid,
          `The Assistant could not start this after ${MAX_START_TRIES} tries.`,
          {
            kind: 'owner'
          }
        )
        .catch(() => undefined)
    }
  }
}

let running: Promise<void> | null = null

/** One round: starts the oldest waiting entry if there is room. Never throws. */
export function drainAssistantQueueOnce(
  runtime: DrainRuntime,
  deps: DrainDeps = realDeps
): Promise<void> {
  running ??= (async () => {
    try {
      await drainLoop(runtime, deps)
    } catch (error) {
      console.warn('[assistant] the line could not be read', error)
    } finally {
      running = null
    }
  })()
  return running
}

async function drainLoop(runtime: DrainRuntime, deps: DrainDeps): Promise<void> {
  // The switch off leaves the line standing still (D15).
  for (let guard = 0; guard < 50 && readAssistantSettings().enabled; guard += 1) {
    const entry = readAssistantQueue().at(0)
    if (!entry) {
      return
    }
    if (await deps.itemClosed(runtime, entry)) {
      dequeueAssistantStart(entry.id)
      continue
    }
    if (deps.active(runtime) >= readAssistantSettings().maxWorkers) {
      return
    }
    try {
      await deps.start(runtime, entry)
      dequeueAssistantStart(entry.id)
    } catch (error) {
      const tries = entry.tries + 1
      if (tries >= MAX_START_TRIES) {
        dequeueAssistantStart(entry.id)
        await deps.gaveUp(runtime, entry, error)
      } else {
        updateAssistantBook((book) => {
          const found = book.queue.find((queued) => queued.id === entry.id)
          if (found) {
            found.tries = tries
          }
        })
        return
      }
    }
  }
}

/** A worker's record changed: starts a round, at most once a second. */
let lastSignal = 0
let scheduled: ReturnType<typeof setTimeout> | null = null
export function signalAssistantQueue(runtime: DrainRuntime): void {
  if (scheduled || !assistantInUse()) {
    return
  }
  const wait = Math.max(0, lastSignal + MIN_GAP_MS - Date.now())
  scheduled = setTimeout(() => {
    scheduled = null
    lastSignal = Date.now()
    void round(runtime)
  }, wait)
  scheduled.unref?.()
}

/** Whether anything is waiting on a clock: a start in line, a job given out, or a worker of the tree
 *  running (a stuck one is noticed by a round, not by an event). */
function somethingToWatch(runtime: DrainRuntime): boolean {
  try {
    const book = readAssistantBook()
    return book.queue.length > 0 || book.jobs.length > 0 || realDeps.active(runtime) > 0
  } catch {
    return false
  }
}

/** One round of the line and the alerts, then the next one a minute on if there is still something to
 *  watch. When the Assistant is idle no timer is left. */
async function round(runtime: DrainRuntime): Promise<void> {
  await Promise.allSettled([drainAssistantQueueOnce(runtime), runAssistantAlerts(runtime)])
  if (!stopped.has(runtime) && somethingToWatch(runtime)) {
    armRound(runtime, EVERY_MS)
  }
}

const timers = new WeakMap<object, ReturnType<typeof setTimeout>>()
const stopped = new WeakSet<object>()

function armRound(runtime: DrainRuntime, wait: number): void {
  if (timers.has(runtime)) {
    return
  }
  const timer = setTimeout(() => {
    timers.delete(runtime)
    void round(runtime)
  }, wait)
  timer.unref?.()
  timers.set(runtime, timer)
}

const timersStarted = new WeakSet<object>()

/** From Orca's start, only when the Assistant has a part in this Orca (a runtime that never had it makes no
 *  timer at all); the settings call starts them when the owner first turns it on. */
export function maybeStartAssistantQueueTimers(runtime: DrainRuntime): () => void {
  return assistantInUse() ? startAssistantQueueTimers(runtime) : () => {}
}

/** For the bots runtime's base class, which is only ever an OrcaRuntimeService: it passes itself. */
export function startAssistantQueueFrom(host: object): () => void {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the abstract bots base is only ever instantiated as OrcaRuntimeService, its sole concrete subclass.
  return maybeStartAssistantQueueTimers(host as DrainRuntime)
}

/** A worker's record changed, told by the bots runtime's base class (see startAssistantQueueFrom). */
export function signalAssistantQueueFrom(host: object): void {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: same as startAssistantQueueFrom.
  signalAssistantQueue(host as DrainRuntime)
}

/** A round 20 seconds after, then one a minute while there is something to watch; once per runtime.
 *  Returns the stop. */
export function startAssistantQueueTimers(runtime: DrainRuntime): () => void {
  if (timersStarted.has(runtime)) {
    return () => {}
  }
  timersStarted.add(runtime)
  stopped.delete(runtime)
  armRound(runtime, FIRST_RUN_MS)
  return () => {
    stopped.add(runtime)
    const timer = timers.get(runtime)
    if (timer) {
      clearTimeout(timer)
      timers.delete(runtime)
    }
  }
}
