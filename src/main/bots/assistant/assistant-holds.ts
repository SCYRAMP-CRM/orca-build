// The holds that are open now: questions of the tree's workers that wait for the owner. Read from
// Orca's own stop reports of open approvals (the same records the worker's card is drawn from).
import { redact } from '../../../shared/bots/assistant-hold/types'
import type { OpenHold } from '../../../shared/bots/assistant-owner-yes'
import { recentOpenApprovalReports } from '../../runtime/orchestration/workers/approvals/worker-approval-report'
import type { OrchestrationDb } from '../../runtime/orchestration/db/orchestration-db'
import { updateAssistantBook } from './assistant-book'
import { assistantTreeContext } from './assistant-context'
import { assistantRole } from './assistant-tree'

export type AssistantHoldRecord = OpenHold & {
  approvalId: string
  dispatchId: string
  /** The call itself, as the worker's agent showed it; secrets taken out. */
  command: string | null
}

type RuntimeForHolds = Parameters<typeof assistantTreeContext>[0] & {
  getOrchestrationDb(): OrchestrationDb
}

/** The call as the owner reads it: the shell command itself when the agent showed it as JSON. */
export function commandOf(detail: string | null): string | null {
  if (detail === null) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(detail)
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'command' in parsed &&
      typeof parsed.command === 'string'
    ) {
      return redact(parsed.command)
    }
  } catch {
    // Plain text stays as it is.
  }
  return redact(detail)
}

const dayOf = (now: number): string => new Date(now).toISOString().slice(0, 10)

/** Hold numbers are small and count per day: the first question of a day is 1. The number sticks to
 *  its question, and the time is when Orca first saw it, never earlier than it was asked. */
function numbered(
  approvals: readonly { approvalId: string }[],
  now: number
): Map<string, { n: number; at: number }> {
  return updateAssistantBook((book) => {
    const day = dayOf(now)
    const result = new Map<string, { n: number; at: number }>()
    for (const { approvalId } of approvals) {
      let entry = book.holds.find((hold) => hold.approvalId === approvalId)
      if (!entry) {
        const today = book.holds.filter((hold) => hold.day === day).map((hold) => hold.n)
        entry = { approvalId, n: (today.length > 0 ? Math.max(...today) : 0) + 1, day, at: now }
        book.holds.push(entry)
      }
      result.set(approvalId, { n: entry.n, at: entry.at })
    }
    return result
  })
}

/** Every open question of a worker in the Assistant's tree, oldest first. */
export function readOpenHolds(runtime: RuntimeForHolds, now = Date.now()): AssistantHoldRecord[] {
  let reports: ReturnType<typeof recentOpenApprovalReports>
  try {
    reports = recentOpenApprovalReports(runtime.getOrchestrationDb())
  } catch {
    return []
  }
  const tree = assistantTreeContext(runtime)
  const mine = reports.filter(({ dispatch }) => {
    const session = dispatch.assignee_orca_session_id
    return session !== null && assistantRole(tree, session) === 'worker'
  })
  if (mine.length === 0) {
    return []
  }
  const numbers = numbered(
    mine.map(({ approval }) => ({ approvalId: approval.approvalId })),
    now
  )
  return mine
    .map(({ approval, dispatch }) => {
      const placed = numbers.get(approval.approvalId) ?? { n: 0, at: now }
      return {
        number: placed.n,
        at: placed.at,
        approvalId: approval.approvalId,
        dispatchId: dispatch.id,
        say: redact(approval.summary.reason ?? approval.summary.title),
        command: commandOf(approval.summary.detail)
      }
    })
    .toSorted((a, b) => a.at - b.at || a.number - b.number)
}
