// Before a copy writes anything it asks the database whether this login may add rows to the table, column by column, so a refused
// part is named in plain words (and skipped) instead of failing half way.
import type { Tx } from './sql-facade'

export async function mayAdd(tx: Tx, table: string, columns: readonly string[]): Promise<boolean> {
  const rows = await tx`
    select coalesce(bool_and(has_column_privilege(current_user, ${table}, c, 'INSERT')), false) as ok
    from unnest(${[...columns]}::text[]) as c`
  return rows[0]?.ok === true
}

export const EMAIL_COLUMNS = [
  'owner_id',
  'source',
  'source_id',
  'source_hash',
  'address',
  'recovery_email',
  'phone',
  'description',
  'has_password',
  'password_enc',
  'password_mac',
  'is_disabled',
  'created_by_name',
  'source_created_at',
  'source_updated_at',
  'last_seen_at',
  'gone_from_source'
]
export const EMAIL_USE_COLUMNS = [
  'email_id',
  'source_id',
  'used_for',
  'description',
  'sort_order',
  'last_seen_at',
  'gone_from_source'
]
export const CODEBASE_COLUMNS = [
  'owner_id',
  'source',
  'source_id',
  'source_hash',
  'name',
  'repo_url',
  'repo_url_hidden',
  'local_path',
  'description',
  'description_hidden',
  'stack',
  'owner_name',
  'service_names',
  'has_env',
  'env_var_count',
  'is_disabled',
  'source_created_at',
  'source_updated_at',
  'last_seen_at',
  'gone_from_source',
  'gone_at'
]
export const DETAIL_COLUMNS = [
  'codebase_id',
  'source_id',
  'name',
  'kind',
  'url',
  'url_hidden',
  'description',
  'description_hidden',
  'email_source_id',
  'sort_order',
  'is_disabled',
  'last_seen_at',
  'gone_from_source'
]
export const PLATFORM_COLUMNS = [
  'owner_id',
  'source',
  'source_id',
  'source_hash',
  'platform',
  'account_type',
  'name',
  'sign_in_email',
  'email_source_id',
  'phone',
  'contact_name',
  'account_type_disabled',
  'contact_linked',
  'contact_disabled',
  'has_password',
  'is_disabled',
  'source_created_at',
  'source_updated_at',
  'last_seen_at',
  'gone_from_source',
  'gone_at'
]
export const PLATFORM_LINK_COLUMNS = [
  'platform_id',
  'codebase_source_id',
  'parts',
  'last_seen_at',
  'gone_from_source'
]
