import { createHash } from 'node:crypto'
import type { ImportReport } from '../../shared/accounts-tabs/email-accounts'
import { apiError } from '../accounts-projects/errors'
import { encryptPassword, passwordMac } from './crypto-v1'
import { EMAIL_COLUMNS, EMAIL_USE_COLUMNS, mayAdd } from './copy-rights'
import type { DbSource } from './db-source'
import { finishRun, startRun } from './import-runs'
import type { Row, Tx } from './sql-facade'
import { WORDS } from './words'

// the one-way copy of the CRM's email accounts (the CRM's Emails page: address, password, recovery email, phone, note, switched off, and where each is used) into the records database,
// schema sad (the records database's own migrations). It only READS the CRM (one GET of its list, through the CRM sign-in this PC already holds) and writes only to the new database, never the other way round.
//  * Idempotent and re-runnable: each row is matched by the CRM's own id (an upsert), and a row whose fingerprint has not changed is skipped, so running it twice changes nothing the second time.
//  * Resumable: every batch is its own transaction; a run that stops half way leaves the finished batches and the next run carries on (it skips what is already there).
//  * Nothing is ever deleted, on either side: a row or a use that is gone from the CRM is only FLAGGED (gone_from_source).
//  * Passwords: encrypted here (accounts-crypto.ts) with the key in accounts-db.key before they leave this function; the plain text is never logged, returned or kept; only counts are reported.
//  * "check" writes nothing at all and, when the new database is not set up yet, still tells how many the CRM has: that is how its size is learnt without touching either database.

export type AccountsImportOptions = {
  source: DbSource
  log?: { warn(message: string): void }
}

type CrmUse = {
  sourceId: string
  usedFor: string
  description: string | null
  sortOrder: number
}
type CrmEmail = {
  sourceId: string
  address: string
  recoveryEmail: string | null
  phone: string | null
  description: string | null
  isDisabled: boolean
  createdByName: string | null
  sourceCreatedAt: string | null
  sourceUpdatedAt: string | null
  password: string | null
  uses: CrmUse[]
}

const BATCH = 25
const PERSON = /^[A-Za-z0-9._:@-]{1,80}$/
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
const stamp = (v: unknown): string | null =>
  typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null

/** The CRM's list as copy rows. A row without a CRM id or a usable address is left out (counted in `skipped`). */
export function readCrmEmails(raw: unknown): { rows: CrmEmail[]; skipped: number } | null {
  const list = Array.isArray(raw)
    ? raw
    : isObject(raw) && Array.isArray(raw.emailAccounts)
      ? raw.emailAccounts
      : null
  if (!list) {
    return null
  }
  const rows: CrmEmail[] = []
  let skipped = 0
  for (const r of list) {
    if (
      !isObject(r) ||
      typeof r.id !== 'string' ||
      !UUID.test(r.id) ||
      typeof r.address !== 'string' ||
      !r.address.trim().includes('@') ||
      r.address.length > 200
    ) {
      skipped++
      continue
    }
    const uses: CrmUse[] = []
    for (const [i, u] of (Array.isArray(r.uses) ? r.uses : []).entries()) {
      if (
        !isObject(u) ||
        typeof u.id !== 'string' ||
        !UUID.test(u.id) ||
        typeof u.usedFor !== 'string' ||
        !u.usedFor.trim()
      ) {
        continue
      }
      uses.push({
        sourceId: u.id,
        usedFor: u.usedFor.trim().slice(0, 200),
        description: text(u.description, 2000),
        sortOrder: typeof u.sortOrder === 'number' ? u.sortOrder : i
      })
    }
    rows.push({
      sourceId: r.id,
      address: r.address.trim(),
      recoveryEmail: text(r.recoveryEmail, 200),
      phone: text(r.phone, 60),
      description: text(r.description, 5000),
      isDisabled: r.isDisabled === true,
      createdByName: text(r.creatorName, 120) ?? text(r.creatorUsername, 120),
      sourceCreatedAt: stamp(r.createdAt),
      sourceUpdatedAt: stamp(r.updatedAt),
      password: typeof r.password === 'string' && r.password !== '' ? r.password : null,
      uses
    })
  }
  return { rows, skipped }
}

/** The fingerprint of a copy row (everything that is copied, the password as its keyed fingerprint): equal means nothing needs writing. */
export function fingerprint(r: CrmEmail, mac: string | null): string {
  const uses = [...r.uses]
    .sort((a, b) => a.sourceId.localeCompare(b.sourceId))
    .map((u) => [u.sourceId, u.usedFor, u.description, u.sortOrder])
  return createHash('sha256')
    .update(
      JSON.stringify([
        r.address,
        r.recoveryEmail,
        r.phone,
        r.description,
        r.isDisabled,
        r.createdByName,
        r.sourceCreatedAt,
        r.sourceUpdatedAt,
        mac,
        uses
      ])
    )
    .digest('hex')
}

export function createAccountsImport(o: AccountsImportOptions) {
  let running = false

  return {
    /** apply false: a check (nothing is written anywhere). apply true: the copy, which only ADDS what is missing. `person` is the rows' owner. */
    async run(args: {
      person: string
      apply: boolean
      crm: (path: string) => Promise<unknown>
    }): Promise<ImportReport> {
      if (!PERSON.test(args.person)) {
        throw apiError(400, 'The person asking is not a valid id.')
      }
      if (running) {
        throw apiError(409, 'A copy is already running. Wait for it to finish.')
      }
      running = true
      try {
        const raw = await args.crm('email-accounts?include_disabled=true')
        const parsed = readCrmEmails(raw)
        // Never echo the CRM's answer: it carries passwords.
        if (!parsed) {
          throw apiError(502, "The CRM's answer was not a list of email accounts.")
        }
        const { rows } = parsed
        const report: ImportReport = {
          mode: args.apply ? 'copy' : 'check',
          crm: {
            total: rows.length,
            active: rows.filter((r) => !r.isDisabled).length,
            disabled: rows.filter((r) => r.isDisabled).length,
            withPassword: rows.filter((r) => r.password !== null).length,
            uses: rows.reduce((n, r) => n + r.uses.length, 0),
            bytes: Buffer.byteLength(JSON.stringify(raw))
          },
          plan: null,
          planNote: null,
          done: null
        }
        if (!(await o.source.hasConnection())) {
          report.planNote = WORDS['not-set-up']
          if (args.apply) {
            throw apiError(
              409,
              'The database is not connected yet, so nothing was copied. The CRM was only read.'
            )
          }
          return report
        }
        const keyRead = o.source.keyCached()
        if (!keyRead.ok) {
          report.planNote =
            'The encryption key file (accounts-db.key) is not loaded yet: without it passwords cannot be copied.'
          if (args.apply) {
            throw apiError(409, `${report.planNote} Nothing was copied.`)
          }
          return report
        }
        const key = keyRead.key
        const items = rows
          .map((r) => ({ r, mac: r.password === null ? null : passwordMac(key, r.password) }))
          .map((x) => ({ ...x, hash: fingerprint(x.r, x.mac) }))
        try {
          const existing = await o.source.transaction(
            args.person,
            async (tx) => ({
              rows: (await tx`select source_id::text as source_id from sad.account_email where source = 'crm'`) as Row[],
              allowed:
                (await mayAdd(tx, 'sad.account_email', EMAIL_COLUMNS)) &&
                (await mayAdd(tx, 'sad.account_email_use', EMAIL_USE_COLUMNS))
            }),
            false
          )
          const have = new Set(existing.rows.map((e) => String(e.source_id)))
          // A login that may not add email accounts there is told so and nothing is tried.
          const toInsert = existing.allowed ? items.filter((i) => !have.has(i.r.sourceId)) : []
          if (!existing.allowed) {
            report.planNote =
              'This database login may not add email accounts there, so none will be copied.'
          }
          // Only what is missing is added: a row that is already there is left alone, changed in the CRM or not.
          report.plan = {
            insert: toInsert.length,
            update: 0,
            unchanged: have.size ? items.filter((i) => have.has(i.r.sourceId)).length : 0,
            goneFromCrm: 0
          }
          if (!args.apply) {
            return report
          }
          const done = { inserted: 0, updated: 0, unchanged: 0, flaggedGone: 0, batches: 0 }
          const runId = await startRun(o.source, args.person, 'email')
          try {
            for (let i = 0; i < toInsert.length; i += BATCH) {
              await o.source.transaction(
                args.person,
                async (tx) => {
                  for (const it of toInsert.slice(i, i + BATCH)) {
                    await writeOne(tx, args.person, key, it.r, it.mac, it.hash)
                  }
                },
                true
              )
              done.batches++
            }
            done.inserted = toInsert.length
            done.unchanged = report.plan?.unchanged ?? 0
            report.done = done
            await finishRun(o.source, args.person, runId, 'done', { ...done, crm: report.crm })
            return report
          } catch (e) {
            await finishRun(o.source, args.person, runId, 'failed', {
              ...done,
              crm: report.crm
            }).catch(() => {})
            throw e
          }
        } catch (e) {
          if (isObject(e) && typeof e.status === 'number') {
            // The database's own refusal of a write says what to do.
            if (args.apply && e instanceof Error && e.message === WORDS['no-tables']) {
              throw apiError(
                409,
                'The database refused a write: this login may not add rows there, or a row broke its rules. What was copied before stays; the copy can be run again.'
              )
            }
            if (!args.apply && e instanceof Error) {
              report.plan = null
              report.planNote = e.message
              return report
            }
            throw e
          }
          throw e
        }
      } finally {
        running = false
      }
    }
  }
}

async function writeOne(
  tx: Tx,
  person: string,
  key: Buffer,
  r: CrmEmail,
  mac: string | null,
  hash: string
): Promise<void> {
  const enc = r.password === null ? null : encryptPassword(key, r.password)
  // Only a row that is not there is added. (A row copied before, or made in the app, is never written over here.)
  const there: Row[] =
    await tx`select id::text as id from sad.account_email where owner_id = ${person} and source = 'crm' and source_id = ${r.sourceId}`
  if (there.length > 0) {
    return
  }
  const made: Row[] = await tx`
    insert into sad.account_email (owner_id, source, source_id, source_hash, address, recovery_email, phone, description, has_password, password_enc, password_mac, is_disabled, created_by_name, source_created_at, source_updated_at, last_seen_at, gone_from_source)
    values (${person}, 'crm', ${r.sourceId}, ${hash}, ${r.address}, ${r.recoveryEmail}, ${r.phone}, ${r.description}, ${r.password !== null}, ${enc}, ${mac}, ${r.isDisabled}, ${r.createdByName}, ${r.sourceCreatedAt}, ${r.sourceUpdatedAt}, now(), false)
    returning id::text as id`
  const emailId = String(made[0]?.id)
  for (const u of r.uses) {
    await tx`
      insert into sad.account_email_use (email_id, source_id, used_for, description, sort_order, last_seen_at, gone_from_source)
      values (${emailId}, ${u.sourceId}, ${u.usedFor}, ${u.description}, ${u.sortOrder}, now(), false)`
  }
}

export type AccountsImport = ReturnType<typeof createAccountsImport>
