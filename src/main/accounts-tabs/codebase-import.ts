import type { CodebaseImportReport, CopyPlan } from '../../shared/accounts-tabs/codebase-accounts'
import { apiError } from '../accounts-projects/errors'
import {
  SEP,
  codebaseFingerprint,
  platformFingerprint,
  readCrmCodebases,
  readCrmPlatforms,
  type CopyCodebase,
  type CopyPlatform
} from './codebase-import-read'
import {
  CODEBASE_COLUMNS,
  DETAIL_COLUMNS,
  PLATFORM_COLUMNS,
  PLATFORM_LINK_COLUMNS,
  mayAdd
} from './copy-rights'
import type { DbSource } from './db-source'
import { finishRun, startRun } from './import-runs'
import type { Row, Tx } from './sql-facade'
import { WORDS } from './words'

// The one-way copy of the CRM's Codebases and platform accounts into the owner's records database. It only READS the CRM (two reads,
// through the owner's own CRM sign-in) and only ADDS what is missing: a row that is already there is left alone. No secret is copied
// (see codebase-import-read.ts). "Check" writes nothing and still says how many the CRM has when the database cannot be reached.

export type CodebaseImportOptions = {
  source: DbSource
  log?: { warn(message: string): void }
}

const PERSON = /^[A-Za-z0-9._:@-]{1,80}$/
const BATCH = 10
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Only what is missing is added: what is already there is left alone, changed in the CRM or not, and nothing is flagged. */
function plan<T extends { id: string }>(items: T[], have: Set<string>) {
  const toInsert = items.filter((i) => !have.has(i.id))
  const kept = items.length - toInsert.length
  const p: CopyPlan = { insert: toInsert.length, update: 0, unchanged: kept, goneFromCrm: 0 }
  return { p, toInsert }
}

export function createCodebaseImport(o: CodebaseImportOptions) {
  let running = false

  return {
    /** apply false: a check (nothing is written anywhere). apply true: the copy, which only ADDS what is missing. */
    async run(args: {
      person: string
      apply: boolean
      crm: (path: string) => Promise<unknown>
    }): Promise<CodebaseImportReport> {
      if (!PERSON.test(args.person)) {
        throw apiError(400, 'The person asking is not a valid id.')
      }
      if (running) {
        throw apiError(409, 'A copy is already running. Wait for it to finish.')
      }
      running = true
      try {
        const rawCb = await args.crm('codebases?include_disabled=true')
        const rawPl = await args.crm('vercel-accounts')
        const cbs = readCrmCodebases(rawCb)
        const pls = readCrmPlatforms(rawPl)
        // Never echo the CRM's answer: it carries .env files and passwords.
        if (!cbs) {
          throw apiError(502, "The CRM's answer was not a list of codebases.")
        }
        if (!pls) {
          throw apiError(502, "The CRM's answer was not a list of platform accounts.")
        }
        const report: CodebaseImportReport = {
          mode: args.apply ? 'copy' : 'check',
          crm: {
            codebases: cbs.rows.length,
            live: cbs.rows.filter((r) => !r.isDisabled).length,
            retired: cbs.rows.filter((r) => r.isDisabled).length,
            withEnv: cbs.rows.filter((r) => r.hasEnv).length,
            envVars: cbs.rows.reduce((n, r) => n + r.envVarCount, 0),
            details: cbs.rows.reduce((n, r) => n + r.details.length, 0),
            platforms: pls.rows.length,
            links: pls.rows.reduce((n, p) => n + p.links.length, 0),
            hiddenValues: cbs.hidden,
            bytes:
              Buffer.byteLength(JSON.stringify(rawCb)) + Buffer.byteLength(JSON.stringify(rawPl))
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
        const cItems = cbs.rows.map((c) => ({ c, id: c.sourceId, hash: codebaseFingerprint(c) }))
        const pItems = pls.rows.map((p) => ({ p, id: p.sourceId, hash: platformFingerprint(p) }))
        try {
          const existing = await o.source.transaction(
            args.person,
            async (tx) => {
              const a: Row[] =
                await tx`select source_id::text as source_id from sad.account_codebase where source = 'crm'`
              const b: Row[] =
                await tx`select source_id::text as source_id from sad.account_platform where source = 'crm'`
              const codebasesOk =
                (await mayAdd(tx, 'sad.account_codebase', CODEBASE_COLUMNS)) &&
                (await mayAdd(tx, 'sad.account_codebase_detail', DETAIL_COLUMNS))
              const platformsOk =
                (await mayAdd(tx, 'sad.account_platform', PLATFORM_COLUMNS)) &&
                (await mayAdd(tx, 'sad.account_platform_codebase', PLATFORM_LINK_COLUMNS))
              return { a, b, codebasesOk, platformsOk }
            },
            false
          )
          const cPlan = plan(cItems, new Set(existing.a.map((e) => String(e.source_id))))
          const pPlan = plan(pItems, new Set(existing.b.map((e) => String(e.source_id))))
          // A part this login may not add is named and skipped, not tried.
          const notes: string[] = []
          if (!existing.codebasesOk) {
            cPlan.toInsert.length = 0
            cPlan.p.insert = 0
            notes.push('This database login may not add codebases there, so none will be copied.')
          }
          if (!existing.platformsOk) {
            pPlan.toInsert.length = 0
            pPlan.p.insert = 0
            notes.push(
              'This database login may not add platform accounts there (the database allows adding them only in the app), so none will be copied.'
            )
          }
          report.planNote = notes.length > 0 ? notes.join(' ') : null
          report.plan = { codebases: cPlan.p, platforms: pPlan.p }
          if (!args.apply) {
            return report
          }
          const done = {
            codebases: { inserted: 0, updated: 0, unchanged: 0, flaggedGone: 0 },
            platforms: { inserted: 0, updated: 0, unchanged: 0, flaggedGone: 0 },
            batches: 0
          }
          const runId = await startRun(o.source, args.person, 'codebase')
          try {
            for (let i = 0; i < cPlan.toInsert.length; i += BATCH) {
              await o.source.transaction(
                args.person,
                async (tx) => {
                  for (const it of cPlan.toInsert.slice(i, i + BATCH)) {
                    await writeCodebase(tx, args.person, it.c, it.hash)
                  }
                },
                true
              )
              done.batches++
            }
            for (let i = 0; i < pPlan.toInsert.length; i += BATCH) {
              await o.source.transaction(
                args.person,
                async (tx) => {
                  for (const it of pPlan.toInsert.slice(i, i + BATCH)) {
                    await writePlatform(tx, args.person, it.p, it.hash)
                  }
                },
                true
              )
              done.batches++
            }
            done.codebases = {
              inserted: cPlan.p.insert,
              updated: 0,
              unchanged: cPlan.p.unchanged,
              flaggedGone: 0
            }
            done.platforms = {
              inserted: pPlan.p.insert,
              updated: 0,
              unchanged: pPlan.p.unchanged,
              flaggedGone: 0
            }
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
          }
          throw e
        }
      } finally {
        running = false
      }
    }
  }
}

async function writeCodebase(tx: Tx, person: string, c: CopyCodebase, hash: string): Promise<void> {
  // Only a codebase that is not there is added; one that is already there (copied before or edited in the app) is left alone.
  const there: Row[] =
    await tx`select id::text as id from sad.account_codebase where owner_id = ${person} and source = 'crm' and source_id = ${c.sourceId}`
  if (there.length > 0) {
    return
  }
  const saved: Row[] = await tx`
    insert into sad.account_codebase (owner_id, source, source_id, source_hash, name, repo_url, repo_url_hidden, local_path, description, description_hidden, stack, owner_name, service_names, has_env, env_var_count,
      is_disabled, source_created_at, source_updated_at, last_seen_at, gone_from_source, gone_at)
    values (${person}, 'crm', ${c.sourceId}, ${hash}, ${c.name}, ${c.repoUrl}, ${c.repoUrlHidden}, ${c.localPath}, ${c.description}, ${c.descriptionHidden}, ${c.stack}, ${c.ownerName}, string_to_array(${c.serviceNames.join(SEP)}, chr(31)), ${c.hasEnv},
      ${c.envVarCount}, ${c.isDisabled}, ${c.sourceCreatedAt}, ${c.sourceUpdatedAt}, now(), false, null)
    returning id::text as id`
  const cid = String(saved[0]?.id)
  for (const d of c.details) {
    await tx`
      insert into sad.account_codebase_detail (codebase_id, source_id, name, kind, url, url_hidden, description, description_hidden, email_source_id, sort_order, is_disabled, last_seen_at, gone_from_source)
      values (${cid}, ${d.sourceId}, ${d.name}, ${d.kind}, ${d.url}, ${d.urlHidden}, ${d.description}, ${d.descriptionHidden}, ${d.emailSourceId}, ${d.sortOrder}, ${d.isDisabled}, now(), false)`
  }
}

async function writePlatform(tx: Tx, person: string, p: CopyPlatform, hash: string): Promise<void> {
  const there: Row[] =
    await tx`select id::text as id from sad.account_platform where owner_id = ${person} and source = 'crm' and source_id = ${p.sourceId}`
  if (there.length > 0) {
    return
  }
  const saved: Row[] = await tx`
    insert into sad.account_platform (owner_id, source, source_id, source_hash, platform, account_type, name, sign_in_email, email_source_id, phone, contact_name, account_type_disabled, contact_linked, contact_disabled, has_password, is_disabled,
      source_created_at, source_updated_at, last_seen_at, gone_from_source, gone_at)
    values (${person}, 'crm', ${p.sourceId}, ${hash}, ${p.platform}, ${p.accountType}, ${p.name}, ${p.signInEmail}, ${p.emailSourceId}, ${p.phone}, ${p.contactName}, ${p.accountTypeDisabled}, ${p.contactLinked}, ${p.contactDisabled}, ${p.hasPassword}, ${p.isDisabled},
      ${p.sourceCreatedAt}, ${p.sourceUpdatedAt}, now(), false, null)
    returning id::text as id`
  const pid = String(saved[0]?.id)
  for (const l of p.links) {
    await tx`insert into sad.account_platform_codebase (platform_id, codebase_source_id, parts, last_seen_at, gone_from_source) values (${pid}, ${l.codebaseSourceId}, string_to_array(${l.parts.join(SEP)}, chr(31)), now(), false)`
  }
}

export type CodebaseImport = ReturnType<typeof createCodebaseImport>
