import { apiError } from '../accounts-projects/errors'
import { checkCodebaseEdit, type CodebaseEditInput } from '../../shared/accounts-tabs/codebase-edit'
import type { DbSource } from './db-source'
import type { Row, Tx } from './sql-facade'

// A codebase's details can be EDITED in the app, in the records database only; the CRM is never written. Every app edit sets
// app_touched_at; the copy job then leaves the codebase, its detail rows and its links alone. A codebase's environment variables and
// its BE/FE/deployment/database notes are not here: they have their own tables (codebase-tabs.ts).

export type AccountsCodebaseWriteOptions = {
  source: DbSource
}

const UUID = /^[0-9a-f-]{36}$/i
const NO_ROW = 'That codebase is not there any more.'

function need<T>(c: { ok: true; value: T } | { ok: false; message: string }): T {
  if (!c.ok) {
    throw apiError(400, c.message)
  }
  return c.value
}

export function createAccountsCodebaseWrite(o: AccountsCodebaseWriteOptions) {
  const run = <T>(person: string, fn: (tx: Tx) => Promise<T>): Promise<T> =>
    o.source.transaction(person, fn, true)

  return {
    /** A codebase made in the app (source 'app'): the owner's, in this database only. Nothing is written to the CRM. */
    async create(person: string, raw: unknown): Promise<{ id: string }> {
      const v: CodebaseEditInput = need(checkCodebaseEdit(raw))
      return run(person, async (tx) => {
        const made: Row[] =
          await tx`insert into sad.account_codebase (owner_id, source, name, repo_url, local_path, description, stack, owner_name, is_disabled)
          values (${person}, 'app', ${v.name}, ${v.repoUrl}, ${v.localPath}, ${v.description}, ${v.stack}, ${v.ownerName}, ${v.retired}) returning id::text as id`
        return { id: String(made[0]?.id) }
      })
    },

    async update(person: string, id: string, raw: unknown): Promise<{ ok: true }> {
      if (!UUID.test(id)) {
        throw apiError(400, 'That codebase id is not valid.')
      }
      const v: CodebaseEditInput = need(checkCodebaseEdit(raw))
      return run(person, async (tx) => {
        const rows: Row[] = await tx`select id from sad.account_codebase where id = ${id}`
        if (rows.length === 0) {
          throw apiError(404, NO_ROW)
        }
        // A value the app writes is the app's own: its "hidden" flags are cleared (the text is shown).
        // A hidden address or description that was not retyped is kept as it is (the CASE leaves its column and its hidden flag alone).
        await tx`update sad.account_codebase set name = ${v.name}, repo_url = case when ${v.keepRepo} then repo_url else ${v.repoUrl} end, repo_url_hidden = case when ${v.keepRepo} then repo_url_hidden else false end,
          local_path = ${v.localPath}, description = case when ${v.keepDescription} then description else ${v.description} end, description_hidden = case when ${v.keepDescription} then description_hidden else false end,
          stack = ${v.stack}, owner_name = ${v.ownerName}, is_disabled = ${v.retired}, app_touched_at = now(), updated_at = now()
          where id = ${id}`
        return { ok: true as const }
      })
    }
  }
}

export type AccountsCodebaseWrite = ReturnType<typeof createAccountsCodebaseWrite>
