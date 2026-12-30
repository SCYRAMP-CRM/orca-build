// Where each person's Claude chats get their login on this computer: the computer's own (`local`) or a subscription the CRM
// gives (`crm`). One small file in the profile folder, keyed by the CRM person, so a restart keeps the choice and another person
// signing in does not inherit it. It holds a word per person: no token, pass or cookie is ever written.

import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { durableWriteTempPath, writeFileDurable } from '../filesystem/durable-file-write'
import type { ClaudeSubscriptionSource } from '../../shared/claude-subscriptions/claude-subscription-status'

export const CLAUDE_SUBSCRIPTION_SOURCE_FILE = 'claude-subscription-source.json'

export type ClaudeSubscriptionSourceStore = {
  /** The person's choice, or null when they have made none. */
  get: (person: string) => Promise<ClaudeSubscriptionSource | null>
  set: (person: string, source: ClaudeSubscriptionSource) => Promise<void>
}

const isSource = (value: unknown): value is ClaudeSubscriptionSource =>
  value === 'local' || value === 'crm'

/** The choices kept in a file in `profile` (read once, written whole on each change). A file that cannot be read or written
 *  leaves the default (`crm`) and the choice for this run only. */
export function fileClaudeSubscriptionSourceStore(
  profile: () => string | null
): ClaudeSubscriptionSourceStore {
  type ProfileChoices = {
    file: string | null
    people: Promise<Map<string, ClaudeSubscriptionSource>>
    writes: Promise<void>
  }
  const loaded = new Map<string | null, ProfileChoices>()

  async function load(file: string | null): Promise<Map<string, ClaudeSubscriptionSource>> {
    const people = new Map<string, ClaudeSubscriptionSource>()
    if (!file) {
      return people
    }
    try {
      const body: { people?: unknown } | null = JSON.parse(await readFile(file, 'utf8'))
      if (typeof body?.people === 'object' && body.people !== null) {
        for (const [person, value] of Object.entries(body.people)) {
          if (isSource(value)) {
            people.set(person, value)
          }
        }
      }
    } catch {
      // No file yet, or one that is not ours: nothing chosen.
    }
    return people
  }

  const state = (): ProfileChoices => {
    const folder = profile()
    const file = folder ? join(folder, CLAUDE_SUBSCRIPTION_SOURCE_FILE) : null
    let current = loaded.get(file)
    if (!current) {
      current = { file, people: load(file), writes: Promise.resolve() }
      loaded.set(file, current)
    }
    return current
  }

  return {
    get: async (person) => (await state().people).get(person) ?? null,
    set: async (person, source) => {
      const current = state()
      const people = await current.people
      people.set(person, source)
      const file = current.file
      if (!file) {
        return
      }
      const contents = `${JSON.stringify({ version: 1, people: Object.fromEntries(people) }, null, 2)}\n`
      current.writes = current.writes
        .then(async () => {
          await mkdir(dirname(file), { recursive: true, mode: 0o700 })
          await writeFileDurable(durableWriteTempPath(file), file, contents, 0o600)
        })
        .catch(() => {
          // The choice holds for this run; the next change tries the file again.
        })
      await current.writes
    }
  }
}

/** For a server with no profile folder, and for tests: the choices last as long as the process. */
export function memoryClaudeSubscriptionSourceStore(): ClaudeSubscriptionSourceStore {
  const kept = new Map<string, ClaudeSubscriptionSource>()
  return {
    get: async (person) => kept.get(person) ?? null,
    set: async (person, source) => void kept.set(person, source)
  }
}
