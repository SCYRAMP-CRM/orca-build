import {
  safeCodebaseRows,
  type CodebasesAnswer
} from '../../shared/accounts-tabs/codebase-accounts'
import type { DbSource } from './db-source'
import type { Row } from './sql-facade'

// The Codebases tab, read from the owner's records database (schema sad). Only SELECTs, each inside a read-only transaction that first
// says who is asking, so the database's row rules decide what that person sees; every row goes through the whitelist of
// shared/accounts-tabs/codebase-accounts.ts on the way out; a failure becomes a plain reason (never the error's text).

export type AccountsCodebasesOptions = {
  source: DbSource
}

export function createAccountsCodebases(o: AccountsCodebasesOptions) {
  return {
    /** The codebases `person` may see, each with its detail rows and the platform accounts connected to it. */
    async list(person: string): Promise<CodebasesAnswer> {
      try {
        const got = await o.source.transaction(
          person,
          async (tx) => {
            const cbs: Row[] = await tx`
            select id, source_id::text as source_id, name, repo_url, repo_url_hidden, local_path, description, description_hidden, stack, owner_name, service_names, has_env, env_var_count, is_disabled, source_updated_at
            from sad.account_codebase order by is_disabled, lower(name) limit 501`
            const details: Row[] = await tx`
            select d.id, d.codebase_id, d.name, d.kind, d.url, d.url_hidden, d.description, d.description_hidden, d.is_disabled, e.id as email_id, e.address as email_address
            from sad.account_codebase_detail d left join sad.account_email e on e.source_id = d.email_source_id
            where d.gone_from_source = false order by d.codebase_id, d.sort_order, d.created_at limit 8000`
            const links: Row[] = await tx`
            select p.id, p.platform, p.account_type, p.name, p.sign_in_email, p.phone, p.has_password, p.is_disabled, pc.codebase_source_id::text as codebase_source_id, pc.parts, e.id as email_id
            from sad.account_platform p join sad.account_platform_codebase pc on pc.platform_id = p.id left join sad.account_email e on e.source_id = p.email_source_id
            where pc.gone_from_source = false order by lower(p.platform), lower(coalesce(p.name, p.sign_in_email, '')) limit 8000`
            return { cbs, details, links }
          },
          false
        )
        const detailsBy = new Map<string, unknown[]>()
        for (const d of got.details) {
          const key = String(d.codebase_id)
          detailsBy.set(key, [
            ...(detailsBy.get(key) ?? []),
            {
              id: String(d.id),
              name: d.name,
              kind: d.kind,
              url: d.url,
              urlHidden: d.url_hidden === true,
              note: d.description,
              noteHidden: d.description_hidden === true,
              disabled: d.is_disabled === true,
              emailId: d.email_id === null || d.email_id === undefined ? null : String(d.email_id),
              emailAddress: d.email_address
            }
          ])
        }
        const platformsBy = new Map<string, unknown[]>()
        for (const l of got.links) {
          const key = String(l.codebase_source_id)
          platformsBy.set(key, [
            ...(platformsBy.get(key) ?? []),
            {
              id: String(l.id),
              platform: l.platform,
              accountType: l.account_type,
              name: l.name,
              signInEmail: l.sign_in_email,
              emailId: l.email_id === null || l.email_id === undefined ? null : String(l.email_id),
              phone: l.phone,
              hasPassword: l.has_password === true,
              disabled: l.is_disabled === true,
              parts: Array.isArray(l.parts) ? l.parts : []
            }
          ])
        }
        const codebases = safeCodebaseRows(
          got.cbs.map((c) => ({
            id: String(c.id),
            name: c.name,
            repoUrl: c.repo_url,
            repoHidden: c.repo_url_hidden === true,
            localPath: c.local_path,
            note: c.description,
            noteHidden: c.description_hidden === true,
            stack: c.stack,
            owner: c.owner_name,
            services: Array.isArray(c.service_names) ? c.service_names : [],
            hasEnv: c.has_env === true,
            envCount: Number(c.env_var_count ?? 0),
            retired: c.is_disabled === true,
            updatedAt: c.source_updated_at,
            details: detailsBy.get(String(c.id)) ?? [],
            platforms: platformsBy.get(String(c.source_id)) ?? []
          }))
        )
        return { connected: true, codebases: codebases ?? [] }
      } catch (e) {
        return o.source.notConnected(e)
      }
    }
  }
}

export type AccountsCodebases = ReturnType<typeof createAccountsCodebases>
