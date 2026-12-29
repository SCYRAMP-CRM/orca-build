// The three lists, one JSON object per row. Only named columns are selected: no sealed password
// column and no environment value is ever asked for.
import type {
  AccountsCodebaseRow,
  AccountsEmailRow,
  AccountsListTab,
  AccountsPlatformRow,
  AccountsRowsByTab
} from '../../shared/accounts-page/accounts-page-types'
import { plainText, safeField, safeLink, safeNote } from './accounts-page-safe-text'

const EMAIL_SQL = `
select row_to_json(t) from (
  select e.id, e.address, e.recovery_email, e.phone, e.description, e.has_password,
    e.authenticator_app, e.authenticator_email, e.source_updated_at,
    (e.is_disabled or e.deleted_at is not null) as disabled,
    (select coalesce(json_agg(u.used_for order by u.sort_order), '[]'::json)
       from sad.account_email_use u
      where u.email_id = e.id and u.gone_from_source = false) as used_for
  from sad.account_email e
  order by lower(e.address) limit 500
) t`

const PLATFORMS_SQL = `
select row_to_json(t) from (
  select p.id, p.platform, p.account_type, p.name, p.sign_in_email, p.phone, p.contact_name,
    p.note, p.has_password, p.has_app_password, p.source_updated_at,
    (p.is_disabled or p.deleted_at is not null) as disabled,
    (select coalesce(json_agg(json_build_object('name', c.name, 'parts', pc.parts)
                              order by lower(c.name)), '[]'::json)
       from sad.account_platform_codebase pc
       left join sad.account_codebase c
         on coalesce(c.source_id, c.id) = pc.codebase_source_id
      where pc.platform_id = p.id and pc.gone_from_source = false) as codebases
  from sad.account_platform p
  order by lower(p.platform), lower(coalesce(p.name, p.sign_in_email, '')) limit 2000
) t`

const CODEBASES_SQL = `
select row_to_json(t) from (
  select c.id, c.name, c.repo_url, c.repo_url_hidden, c.local_path, c.description,
    c.description_hidden, c.stack, c.owner_name, c.service_names, c.env_var_count,
    c.is_disabled as disabled, c.source_updated_at,
    (select coalesce(json_agg(json_build_object('name', d.name, 'kind', d.kind, 'url', d.url,
              'url_hidden', d.url_hidden, 'disabled', d.is_disabled)
              order by d.sort_order, d.created_at), '[]'::json)
       from sad.account_codebase_detail d
      where d.codebase_id = c.id and d.gone_from_source = false) as details,
    (select coalesce(json_agg(json_build_object('platform', p.platform, 'name', p.name,
              'sign_in_email', p.sign_in_email, 'parts', pc.parts)
              order by lower(p.platform)), '[]'::json)
       from sad.account_platform_codebase pc
       join sad.account_platform p on p.id = pc.platform_id
      where pc.codebase_source_id = coalesce(c.source_id, c.id)
        and pc.gone_from_source = false) as platforms
  from sad.account_codebase c
  order by lower(c.name) limit 500
) t`

type Raw = Record<string, unknown>

const list = (value: unknown): Raw[] =>
  Array.isArray(value)
    ? value.filter((item): item is Raw => !!item && typeof item === 'object')
    : []

const texts = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.map((item) => safeField(item, 200)).filter((item): item is string => item !== null)
    : []

const when = (value: unknown): string | null =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value))
    ? new Date(value).toISOString()
    : null

function emailRow(row: Raw): AccountsEmailRow | null {
  const address = plainText(row.address, 200)
  if (!address) {
    return null
  }
  const [note, noteHidden] = safeNote(row.description)
  return {
    id: String(row.id),
    address,
    note,
    noteHidden,
    recoveryEmail: safeField(row.recovery_email, 200),
    phone: safeField(row.phone, 60),
    usedFor: texts(row.used_for),
    hasPassword: row.has_password === true,
    authenticator: safeField(row.authenticator_app, 60) ?? safeField(row.authenticator_email, 200),
    disabled: row.disabled === true,
    updatedAt: when(row.source_updated_at)
  }
}

function platformRow(row: Raw): AccountsPlatformRow | null {
  const platform = safeField(row.platform, 80)
  if (!platform) {
    return null
  }
  const [note, noteHidden] = safeNote(row.note)
  return {
    id: String(row.id),
    platform,
    accountType: safeField(row.account_type, 80),
    name: safeField(row.name, 200),
    signInEmail: safeField(row.sign_in_email, 200),
    phone: safeField(row.phone, 60),
    contactName: safeField(row.contact_name, 200),
    note,
    noteHidden,
    passwordStored: row.has_app_password === true || row.has_password === true,
    codebases: list(row.codebases).flatMap((codebase) => {
      const name = safeField(codebase.name, 200)
      return name ? [{ name, parts: texts(codebase.parts) }] : []
    }),
    disabled: row.disabled === true,
    updatedAt: when(row.source_updated_at)
  }
}

function codebaseRow(row: Raw): AccountsCodebaseRow | null {
  const name = plainText(row.name, 200)
  if (!name) {
    return null
  }
  const [repoUrl, repoHidden] = safeLink(row.repo_url, row.repo_url_hidden === true)
  const [note, noteHidden] = safeNote(row.description, row.description_hidden === true)
  const envCount = Number(row.env_var_count)
  return {
    id: String(row.id),
    name,
    repoUrl,
    repoHidden,
    localPath: safeField(row.local_path),
    note,
    noteHidden,
    stack: safeField(row.stack),
    owner: safeField(row.owner_name, 200),
    services: texts(row.service_names),
    envCount: Number.isInteger(envCount) && envCount > 0 ? envCount : 0,
    details: list(row.details).flatMap((detail) => {
      const detailName = safeField(detail.name, 200)
      if (!detailName) {
        return []
      }
      const [url, urlHidden] = safeLink(detail.url, detail.url_hidden === true)
      return [
        {
          name: detailName,
          kind: safeField(detail.kind, 40),
          url,
          urlHidden,
          disabled: detail.disabled === true
        }
      ]
    }),
    platforms: list(row.platforms).flatMap((link) => {
      const platform = safeField(link.platform, 80)
      return platform
        ? [
            {
              platform,
              name: safeField(link.name, 200),
              signInEmail: safeField(link.sign_in_email, 200),
              parts: texts(link.parts)
            }
          ]
        : []
    }),
    disabled: row.disabled === true,
    updatedAt: when(row.source_updated_at)
  }
}

export const ACCOUNTS_LISTS: {
  [Tab in AccountsListTab]: { sql: string; row: (raw: Raw) => AccountsRowsByTab[Tab] | null }
} = {
  email: { sql: EMAIL_SQL, row: emailRow },
  platforms: { sql: PLATFORMS_SQL, row: platformRow },
  codebases: { sql: CODEBASES_SQL, row: codebaseRow }
}
