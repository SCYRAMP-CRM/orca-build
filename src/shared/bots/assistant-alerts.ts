// When the Assistant tells its owner something (step 8 of the plan): a pure comparison of the live
// list with what was already told. Each key once, ever; switching the Assistant on marks everything
// present as told; several within ten seconds become one line.
import type { AssistantLiveRow } from './bot-assistant-live'

export type AssistantAlertKind = 'needs_you' | 'done' | 'stopped' | 'stuck' | 'could_not_start'

export type AssistantAlert = {
  /** Item or worker, the state, and for a hold its number: told once, ever. */
  key: string
  kind: AssistantAlertKind
  /** One plain line about this piece of work. */
  line: string
}

/** A finished item of the tree, which the live list no longer holds. */
export type FinishedItem = { uid: string; number: number; title: string }

const KIND_OF_STATE: Partial<Record<AssistantLiveRow['state'], AssistantAlertKind>> = {
  needs_you: 'needs_you',
  ready: 'done',
  stopped: 'stopped',
  stuck: 'stuck'
}

const name = (title: string): string => (title.length > 70 ? `${title.slice(0, 69)}…` : title)

const WORDS: Record<AssistantAlertKind, (title: string) => string> = {
  needs_you: (title) => `${name(title)} needs you`,
  done: (title) => `${name(title)} is done`,
  stopped: (title) => `${name(title)} stopped`,
  stuck: (title) => `${name(title)} has made no progress for a while`,
  could_not_start: (title) => `${name(title)} could not be started`
}

/** What is new: rows in an alerting state, and finished items, not told before. */
export function newAlerts(input: {
  rows: readonly AssistantLiveRow[]
  finished?: readonly FinishedItem[]
  told: ReadonlySet<string>
  kinds?: ReadonlySet<AssistantAlertKind>
}): AssistantAlert[] {
  const allowed = (kind: AssistantAlertKind): boolean => input.kinds?.has(kind) ?? true
  const alerts: AssistantAlert[] = []
  const seen = new Set<string>()
  const add = (alert: AssistantAlert): void => {
    if (allowed(alert.kind) && !input.told.has(alert.key) && !seen.has(alert.key)) {
      seen.add(alert.key)
      alerts.push(alert)
    }
  }
  for (const row of input.rows) {
    const kind = KIND_OF_STATE[row.state]
    if (!kind) {
      continue
    }
    const subject = row.itemUid ?? row.dispatchId ?? row.id
    // A hold's question number is part of its key: a second question of the same worker is new.
    const key = `${row.hold ? `hold:${row.hold.approvalId}` : subject}:${kind}`
    add({
      key,
      kind,
      line: WORDS[kind](row.hold ? `Hold ${row.hold.number}: ${row.hold.say}` : row.title)
    })
  }
  for (const item of input.finished ?? []) {
    add({ key: `${item.uid}:done`, kind: 'done', line: WORDS.done(item.title) })
  }
  return alerts
}

export type AssistantNotice = { title: string; body: string; keys: string[] }

/** The name a notice carries; the desktop and phone show it as is. */
const ALERT_TITLE = 'Assistant'

const PLURAL: Record<AssistantAlertKind, (count: number) => string> = {
  needs_you: (n) => `${n} pieces of work need you`,
  done: (n) => `${n} pieces of work are done`,
  stopped: (n) => `${n} pieces of work stopped`,
  stuck: (n) => `${n} pieces of work have made no progress`,
  could_not_start: (n) => `${n} pieces of work could not be started`
}

/** One notice for what is new: a single alert is its own line; several of one kind become "3 pieces
 *  of work are done"; a mix says how many. Null when nothing is new. */
export function foldAlerts(alerts: readonly AssistantAlert[]): AssistantNotice | null {
  if (alerts.length === 0) {
    return null
  }
  const keys = alerts.map((alert) => alert.key)
  if (alerts.length === 1) {
    return { title: ALERT_TITLE, body: alerts[0]!.line, keys }
  }
  const kinds = new Set(alerts.map((alert) => alert.kind))
  const body =
    kinds.size === 1
      ? PLURAL[alerts[0]!.kind](alerts.length)
      : `${alerts.length} pieces of work need a look`
  return { title: ALERT_TITLE, body, keys }
}

/** The ten seconds in which alerts become one. */
export const ALERT_FOLD_MS = 10_000
