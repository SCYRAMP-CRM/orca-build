// The line each copy from the CRM leaves in the records database's own import log: when, what kind, counts only (never a value).
import type { DbSource } from './db-source'
import type { Row } from './sql-facade'

export async function startRun(source: DbSource, person: string, kind: string): Promise<string> {
  return source.transaction(
    person,
    async (tx) => {
      const made: Row[] =
        await tx`insert into sad.account_import_run (owner_id, kind, status) values (${person}, ${kind}, 'running') returning id::text as id`
      return String(made[0]?.id)
    },
    true
  )
}

export async function finishRun(
  source: DbSource,
  person: string,
  runId: string,
  status: 'done' | 'failed',
  counts: Record<string, unknown>
): Promise<void> {
  await source.transaction(
    person,
    async (tx) => {
      await tx`update sad.account_import_run set status = ${status}, finished_at = now(), counts = ${JSON.stringify(counts)}::jsonb where id = ${runId}::uuid`
    },
    true
  )
}
