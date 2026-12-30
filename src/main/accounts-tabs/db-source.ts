// How the records' modules reach the owner's database: one short connection per call, a read-only transaction for reads, and a
// first statement that says which person is asking (the database's own row rules then decide what they see or change).
import { withPostgres } from '../accounts-page/postgres-read-client'
import { loginOf } from '../accounts-projects/db'
import { apiError } from '../accounts-projects/errors'
import type { LocalFiles } from '../accounts-projects/local-files'
import { CERTIFICATE_WORDS, reasonOf, WORDS } from './words'
import { txOver, type Tx } from './sql-facade'

export const PERSON = /^[A-Za-z0-9._:@-]{1,80}$/

export type KeyRead = { ok: true; key: Buffer } | { ok: false; missing: boolean }

export type DbSource = ReturnType<typeof createDbSource>

export function createDbSource(args: { files: LocalFiles; log?: { warn(message: string): void } }) {
  const { files, log } = args
  let cached: KeyRead = { ok: false, missing: true }
  let holders = 0
  return {
    /** Runs `fn` in one transaction for `person`. Failures that are ours (they carry a status) pass; the database's become a plain sentence. */
    async transaction<T>(person: string, fn: (tx: Tx) => Promise<T>, write: boolean): Promise<T> {
      const form = await files.loadConnection()
      if (!form) {
        throw apiError(503, WORDS['not-set-up'])
      }
      if (!PERSON.test(person)) {
        throw apiError(400, 'The person asking is not a valid id.')
      }
      try {
        return await withPostgres(loginOf(form), { readOnly: !write }, async (session) => {
          const tx = txOver(session)
          await tx`select set_config('app.person_id', ${person}, true)`
          return fn(tx)
        })
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'status' in error) {
          throw error
        }
        const { reason, code, certificate } = reasonOf(error)
        log?.warn(`accounts db: ${reason} (${code})`)
        throw apiError(503, certificate ? CERTIFICATE_WORDS : WORDS[reason])
      }
    },

    /** The key of the sealed values, from its sealed file on this computer. */
    async key(): Promise<KeyRead> {
      const key = await files.loadKey()
      return key ? { ok: true, key } : { ok: false, missing: !(await files.hasKey()) }
    },

    /** Loads the key once for the call being answered; the sync readers below then use it. */
    async refreshKey(): Promise<void> {
      holders += 1
      try {
        const key = await files.loadKey()
        cached = key ? { ok: true, key } : { ok: false, missing: !(await files.hasKey()) }
      } catch (error) {
        // A failed read must not leave the call counted: the caller never reaches releaseKey.
        this.releaseKey()
        throw error
      }
    },
    /** Ends one call's use of the key. When no call uses it any more it is wiped from memory. */
    releaseKey(): void {
      holders = Math.max(0, holders - 1)
      if (holders === 0) {
        if (cached.ok) {
          cached.key.fill(0)
        }
        cached = { ok: false, missing: true }
      }
    },
    keyCached: (): KeyRead => cached,

    hasConnection: async (): Promise<boolean> => (await files.connectionSummary()).saved,

    /** The answer a list gives when it cannot be read: a reason and plain words, never the error. */
    notConnected(error: unknown) {
      if (error && typeof error === 'object' && 'status' in error && error instanceof Error) {
        const words = error.message
        const reason = (Object.entries(WORDS).find(([, text]) => text === words)?.[0] ??
          'unreachable') as keyof typeof WORDS
        return { connected: false as const, reason, message: words }
      }
      return {
        connected: false as const,
        reason: 'unreachable' as const,
        message: WORDS.unreachable
      }
    }
  }
}
