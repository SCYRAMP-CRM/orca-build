// What the Assistant's live list says for each row: plain words, no model. Pure, so it is tested alone.
import {
  type AssistantLiveRow,
  type AssistantLiveState,
  assistantRowCounts
} from '../../../../../shared/bots/bot-assistant-live'
import { formatShortTimeAgo } from '../../../../../shared/time-format/short-time-ago'

export const ASSISTANT_STATE_WORDS: Record<AssistantLiveState, string> = {
  working: 'working',
  stuck: 'stuck?',
  needs_you: 'needs you',
  ready: 'ready',
  queued: 'queued',
  waiting: 'waiting',
  stopped: 'stopped',
  out_of_contact: 'out of contact'
}

/** One glyph beside the word, so a state never rests on colour alone. */
export const ASSISTANT_STATE_MARK: Record<AssistantLiveState, string> = {
  working: '●',
  stuck: '▲',
  needs_you: '?',
  ready: '✓',
  queued: '○',
  waiting: '…',
  stopped: '■',
  out_of_contact: '◌'
}

/** "2 running · 1 stuck · 1 needs you": the strip when the list is folded. */
/** The rows in the order they come, in groups: the work of one instance together under its name, and
 *  the rest (no instance) as one group without a heading. A group sits where its first row is. */
export function groupRowsByInstance(
  rows: readonly AssistantLiveRow[]
): { instance: string | null; rows: AssistantLiveRow[] }[] {
  const groups: { instance: string | null; rows: AssistantLiveRow[] }[] = []
  for (const row of rows) {
    const instance = row.instance ?? null
    const group = groups.find((entry) => entry.instance === instance)
    if (group) {
      group.rows.push(row)
    } else {
      groups.push({ instance, rows: [row] })
    }
  }
  return groups
}

export function assistantStripText(rows: readonly AssistantLiveRow[]): string {
  const counts = assistantRowCounts(rows)
  const parts: string[] = []
  if (counts.working > 0) {
    parts.push(`${counts.working} running`)
  }
  if (counts.stuck > 0) {
    parts.push(`${counts.stuck} stuck`)
  }
  if (counts.needs_you > 0) {
    parts.push(`${counts.needs_you} needs you`)
  }
  if (counts.ready > 0) {
    parts.push(`${counts.ready} ready`)
  }
  if (counts.out_of_contact > 0) {
    parts.push(`${counts.out_of_contact} out of contact`)
  }
  if (counts.stopped > 0) {
    parts.push(`${counts.stopped} stopped`)
  }
  if (counts.queued > 0) {
    parts.push(`${counts.queued} queued`)
  }
  return parts.length > 0 ? parts.join(' · ') : 'Nothing running'
}

/** How long a row has been going, or since its last step. */
export function assistantRowAge(row: AssistantLiveRow, now: number): string {
  const at = row.stepAt ?? row.startedAt
  return at === null ? '' : formatShortTimeAgo(at, now)
}

/** The words a tapped row puts in the composer: the next message is for that work. */
export function assistantRowTarget(row: AssistantLiveRow): string {
  const ref =
    row.item !== null ? `#${row.item}` : row.dispatchId ? `dispatch:${row.dispatchId}` : row.id
  return `[to ${ref} ${row.title.replace(/[\][\r\n]+/g, ' ').slice(0, 60)}] `
}

/** The reply ends with the marker the rules ask for when the Assistant was unsure it was work. */
export const ASSISTANT_MAKE_TASK_MARKER = '[Make it a task]'
