// What the voice layer needs from the Assistant chat (step 11 of the plan). The voice speaks as the chat
// it is in; in other chats its `jobs` list comes from background agents, which the Assistant does not
// have. Here the same list is made from the Assistant's own live list. Pure; no voice file is touched.
import type { AssistantLive, AssistantLiveRow, AssistantLiveState } from './bot-assistant-live'

/** The states the voice speaks of. */
export type AssistantVoiceState =
  | 'waiting'
  | 'working'
  | 'needs you'
  | 'done'
  | 'failed'
  | 'stopped'

/** One job as the voice reads it: the shape part 2 gives other chats (`id`, `name`, `activity`,
 *  `ended`, `outcome`, `result`), plus the plan's `state`. */
export type AssistantVoiceJob = {
  id: string
  name: string
  state: AssistantVoiceState
  activity: string | null
  result: string | null
  ended: boolean
  outcome: 'completed' | 'failed' | 'cancelled' | null
}

/** Ended jobs stay in the list this long, so that a slow reader does not miss the end. */
export const ASSISTANT_VOICE_ENDED_KEEP_MS = 2 * 60_000

/** The note that goes with a spoken job in this chat. */
export const ASSISTANT_VOICE_JOB_NOTE =
  'This is work. Make an item and start a worker or give it to an instance now. Do not use a background agent. Reply in one short line.'

const STATE_OF: Record<AssistantLiveState, AssistantVoiceState> = {
  working: 'working',
  stuck: 'working',
  out_of_contact: 'working',
  needs_you: 'needs you',
  queued: 'waiting',
  waiting: 'waiting',
  ready: 'done',
  stopped: 'stopped'
}

const idOf = (row: AssistantLiveRow): string => (row.hold ? `hold:${row.hold.approvalId}` : row.id)

function voiceJob(row: AssistantLiveRow): AssistantVoiceJob {
  const state = STATE_OF[row.state]
  const ended = state === 'done' || state === 'stopped'
  const failed = /fail/i.test(row.step ?? '')
  return {
    id: idOf(row),
    name: row.hold ? `Hold ${row.hold.number}: ${row.hold.say}` : row.title,
    state: ended && failed ? 'failed' : state,
    activity: ended ? null : row.step,
    result: ended ? row.step : null,
    ended,
    outcome: !ended ? null : state === 'done' ? 'completed' : failed ? 'failed' : 'cancelled'
  }
}

/** What was seen last time, so that a job which left the list is told as ended for two minutes. */
export type AssistantVoiceMemory = {
  seen: Map<string, AssistantVoiceJob>
  ended: Map<string, { job: AssistantVoiceJob; at: number }>
}

export const newAssistantVoiceMemory = (): AssistantVoiceMemory => ({
  seen: new Map(),
  ended: new Map()
})

/** The jobs now: those in the live list, with every ended one kept for two minutes. A job that was
 *  running and left the list finished: it is told as done. */
export function assistantVoiceJobs(
  live: AssistantLive,
  memory: AssistantVoiceMemory = newAssistantVoiceMemory(),
  now = Date.now()
): AssistantVoiceJob[] {
  const current = live.rows.map(voiceJob)
  const ids = new Set(current.map((job) => job.id))
  for (const [id, job] of memory.seen) {
    if (!ids.has(id) && !job.ended && !memory.ended.has(id)) {
      memory.ended.set(id, {
        at: now,
        job: {
          ...job,
          state: 'done',
          activity: null,
          result: job.result ?? job.activity,
          ended: true,
          outcome: 'completed'
        }
      })
    }
  }
  for (const job of current) {
    if (job.ended && !memory.ended.has(job.id)) {
      memory.ended.set(job.id, { at: now, job })
    }
  }
  memory.seen = new Map(current.map((job) => [job.id, job]))
  for (const [id, entry] of memory.ended) {
    if (now - entry.at > ASSISTANT_VOICE_ENDED_KEEP_MS) {
      memory.ended.delete(id)
    }
  }
  const running = current.filter((job) => !job.ended)
  const endedNow = [...memory.ended.values()].map((entry) => entry.job)
  const seen = new Set<string>()
  return [...running, ...endedNow].filter((job) => !seen.has(job.id) && seen.add(job.id))
}
