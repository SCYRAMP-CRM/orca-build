// Where each person's Claude chats get their login on this computer: the computer's own (`local`) or a subscription the CRM
// gives (`crm`). One small file in the profile folder, keyed by the CRM person, so a restart keeps the choice and another person
// signing in does not inherit it. It holds a word per person: no token, pass or cookie is ever written.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { ClaudeSubscriptionSource } from '../../shared/claude-subscriptions/claude-subscription-status'

export const CLAUDE_SUBSCRIPTION_SOURCE_FILE = 'claude-subscription-source.json'

export type ClaudeSubscriptionSourceStore = {
  /** The person's choice, or null when they have made none. */
  get: (person: string) => ClaudeSubscriptionSource | null
  set: (person: string, source: ClaudeSubscriptionSource) => void
}

const isSource = (value: unknown): value is ClaudeSubscriptionSource =>
  value === 'local' || value === 'crm'

/** The choices kept in a file in `profile` (read once, written whole on each change). A file that cannot be read or written
 *  leaves the default (`crm`) and the choice for this run only. */
export function fileClaudeSubscriptionSourceStore(
  profile: () => string | null
): ClaudeSubscriptionSourceStore {
  let people: Record<string, ClaudeSubscriptionSource> | null = null
  const path = (): string | null => {
    const folder = profile()
    return folder ? join(folder, CLAUDE_SUBSCRIPTION_SOURCE_FILE) : null
  }
  const load = (): Record<string, ClaudeSubscriptionSource> => {
    if (people) {
      return people
    }
    people = {}
    const file = path()
    if (!file) {
      return people
    }
    try {
      const body: unknown = JSON.parse(readFileSync(file, 'utf8'))
      const kept = (body as { people?: unknown } | null)?.people
      if (typeof kept === 'object' && kept !== null) {
        for (const [person, value] of Object.entries(kept)) {
          if (isSource(value)) {
            people[person] = value
          }
        }
      }
    } catch {
      // No file yet, or one that is not ours: nothing chosen.
    }
    return people
  }
  return {
    get: (person) => load()[person] ?? null,
    set: (person, source) => {
      load()[person] = source
      const file = path()
      if (!file) {
        return
      }
      try {
        mkdirSync(dirname(file), { recursive: true })
        const temporary = `${file}.${process.pid}.tmp`
        writeFileSync(temporary, `${JSON.stringify({ version: 1, people }, null, 2)}\n`, 'utf8')
        renameSync(temporary, file)
      } catch {
        // The choice holds for this run; the next change tries the file again.
      }
    }
  }
}

/** For a server with no profile folder, and for tests: the choices last as long as the process. */
export function memoryClaudeSubscriptionSourceStore(): ClaudeSubscriptionSourceStore {
  const kept = new Map<string, ClaudeSubscriptionSource>()
  return {
    get: (person) => kept.get(person) ?? null,
    set: (person, source) => void kept.set(person, source)
  }
}
