// The Assistant's live list: one row per piece of the owner's running work, read from Orca's own
// records (items, workers and their progress notes), never by asking a model or a worker.

export type AssistantLiveState =
  | 'working'
  | 'stuck'
  | 'needs_you'
  | 'ready'
  | 'queued'
  | 'waiting'
  | 'stopped'
  | 'out_of_contact'

export type AssistantLiveRow = {
  /** `item:<uid>`, `dispatch:<id>` or `queued:<id>`. */
  id: string
  title: string
  state: AssistantLiveState
  /** Who has it: the worker's agent and short id, or the bot whose item it is. */
  who: string | null
  /** The bot the work belongs to, when it is not the one this list is for. */
  bot: string | null
  /** The chat that started it. */
  chat: string | null
  /** Its last real step: the worker's own progress note, else what Orca knows. */
  step: string | null
  /** When that step was recorded. */
  stepAt: number | null
  startedAt: number | null
  item: number | null
  itemUid: string | null
  /** The botId whose item `item` is. */
  itemBotId: string | null
  dispatchId: string | null
  pr: { number: number; url: string | null } | null
  /** A Needs you question, with its quick replies. */
  ask: { question: string; options: string[] } | null
  /** The Assistant started it and it is still running: Undo is offered. */
  canUndo: boolean
  /** A hold: a question of a worker in the tree, waiting for the owner's yes or no. */
  hold: AssistantLiveHold | null
  /** The instance that has the job (its Home's name), when the item was given to one. */
  instance?: string | null
}

export type AssistantLiveHold = {
  /** The small number the owner and the Assistant say it by; counted per day. */
  number: number
  /** What the call would do, in one plain sentence. */
  say: string
  /** The call itself, secrets taken out. */
  command: string | null
  dispatchId: string
  approvalId: string
}

export type AssistantLive = {
  rows: AssistantLiveRow[]
  /** Workers running now, across the owner's bots. */
  running: number
  /** The most the Assistant starts at once. */
  maxWorkers: number
  queued: number
  /** The owner's open chats, without any message text. */
  chats: AssistantLiveChat[]
  /** Pieces of work and chats of other people, left out and only counted. */
  others: number
  at: number
}

export type AssistantLiveChat = {
  id: string
  bot: string
  name: string
  state: 'busy' | 'waiting' | 'idle'
  at: number
}

/** A running worker with no step for this long is stuck: its owner is told once. */
export const ASSISTANT_STUCK_AFTER_MS = 10 * 60_000

const ORDER: Record<AssistantLiveState, number> = {
  needs_you: 0,
  stuck: 1,
  stopped: 2,
  out_of_contact: 3,
  ready: 4,
  working: 5,
  queued: 6,
  waiting: 7
}

/** What needs the owner first, then what is stuck, then what runs; newest first within a state. */
export function sortAssistantRows(rows: readonly AssistantLiveRow[]): AssistantLiveRow[] {
  return rows.toSorted(
    (a, b) =>
      ORDER[a.state] - ORDER[b.state] ||
      (b.stepAt ?? b.startedAt ?? 0) - (a.stepAt ?? a.startedAt ?? 0)
  )
}

/** Counts for the strip: "2 running · 1 stuck · 1 needs you". */
export function assistantRowCounts(
  rows: readonly AssistantLiveRow[]
): Record<AssistantLiveState, number> {
  const counts: Record<AssistantLiveState, number> = {
    working: 0,
    stuck: 0,
    needs_you: 0,
    ready: 0,
    queued: 0,
    waiting: 0,
    stopped: 0,
    out_of_contact: 0
  }
  for (const row of rows) {
    counts[row.state] += 1
  }
  return counts
}

/** A worker is stuck when it runs yet has recorded no step, and nothing else of it has changed, for
 *  `ASSISTANT_STUCK_AFTER_MS`. */
export function assistantWorkerState(signalAt: number | null, now: number): 'working' | 'stuck' {
  return signalAt !== null && now - signalAt > ASSISTANT_STUCK_AFTER_MS ? 'stuck' : 'working'
}
