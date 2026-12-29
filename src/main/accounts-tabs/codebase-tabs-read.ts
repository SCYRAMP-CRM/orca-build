import {
  isSection,
  mayShowName,
  mayShowValue,
  type TabSection,
  type TabsAnswer,
  type TabsVar
} from '../../shared/accounts-tabs/codebase-tabs'
import { decryptPassword } from './crypto-v1'
import { mayListValue } from './env-list-filter'
import { apiError } from '../accounts-projects/errors'
import { iso, NO_CODEBASE, str, uuid, type TabsContext } from './codebase-tabs-context'
import type { Row } from './sql-facade'

/** Only a web address is passed on as a link: anything else (javascript:, data:, a file) is blanked. */
const webAddress = (url: string): string => (/^https?:\/\//i.test(url) ? url : '')

/** Everything in the tabs of one codebase that is not disabled; with `disabled` the disabled rows too, each marked. */
export function createTabsRead(ctx: TabsContext) {
  const { o, runRead, pcLabel, codebaseOr404 } = ctx
  void NO_CODEBASE
  return {
    /**
     * Everything in the tabs of one codebase that is not disabled: the sections' descriptions, the links, the subsets and their variables (values only where they are plain and public). With `disabled` (the page's "Show
     * disabled") the disabled links, sets and variables come back too, each marked `disabled` with the time; a disabled variable carries NO value (it stays sealed) and a disabled set lists NO variables.
     */
    async read(
      person: string,
      codebaseId: string,
      opts: { disabled?: boolean } = {}
    ): Promise<TabsAnswer> {
      const cb = uuid(codebaseId)
      if (!cb) {
        throw apiError(400, 'That codebase id is not valid.')
      }
      const withDisabled = opts.disabled === true
      const key = await o.source.key()
      return runRead(person, async (tx) => {
        await codebaseOr404(tx, cb)
        const secs: Row[] =
          await tx`select section, description from sad.account_codebase_section where codebase_id = ${cb} and deleted_at is null`
        const links: Row[] = withDisabled
          ? await tx`select id, section, label, url, description, deleted_at from sad.account_codebase_link where codebase_id = ${cb} order by sort_order, created_at`
          : await tx`select id, section, label, url, description, deleted_at from sad.account_codebase_link where codebase_id = ${cb} and deleted_at is null order by sort_order, created_at`
        // a link's account (platform_id, from migration 0013). Read only when that column is there: until 0013 is run the links show without accounts (no error).
        const hasAccount: Row[] =
          await tx`select column_name from information_schema.columns where table_schema = 'sad' and table_name = 'account_codebase_link' and column_name = 'platform_id'`
        const accountOf = new Map<
          string,
          { pid: string; platform: string; name: string | null; email: string | null }
        >()
        if (hasAccount.length > 0) {
          // every link of the codebase, disabled or not: the map is keyed by link id and only the links listed above are looked up
          const acc: Row[] =
            await tx`select l.id, l.platform_id, p.platform, p.name, p.sign_in_email from sad.account_codebase_link l join sad.account_platform p on p.id = l.platform_id where l.codebase_id = ${cb} and p.deleted_at is null`
          for (const a of acc) {
            accountOf.set(str(a.id), {
              pid: str(a.platform_id),
              platform: str(a.platform),
              name: a.name == null ? null : str(a.name),
              email: a.sign_in_email == null ? null : str(a.sign_in_email)
            })
          }
        }
        const subs: Row[] = withDisabled
          ? await tx`select id, name, deleted_at from sad.account_env_subset where codebase_id = ${cb} order by sort_order, created_at`
          : await tx`select id, name, deleted_at from sad.account_env_subset where codebase_id = ${cb} and deleted_at is null order by sort_order, created_at`
        // the variables of LIVE sets only (a disabled set lists none: they stay sealed and unlisted until it is enabled)
        const vars: Row[] = withDisabled
          ? await tx`select v.id, v.subset_id, v.name, v.value_sealed, v.deleted_at from sad.account_env_var v join sad.account_env_subset s on s.id = v.subset_id where s.codebase_id = ${cb} and s.deleted_at is null order by v.name`
          : await tx`select v.id, v.subset_id, v.name, v.value_sealed, v.deleted_at from sad.account_env_var v join sad.account_env_subset s on s.id = v.subset_id where s.codebase_id = ${cb} and s.deleted_at is null and v.deleted_at is null order by v.name`
        const sections = { be: '', fe: '', deployment: '', database: '' } as Record<
          TabSection,
          string
        >
        for (const s of secs) {
          if (isSection(s.section)) {
            sections[s.section] = str(s.description)
          }
        }
        const varsBy = new Map<string, TabsVar[]>()
        for (const v of vars) {
          const name = str(v.name)
          if (v.deleted_at != null) {
            // a disabled variable: its name and the time only; the sealed value is never opened for it
            varsBy.set(str(v.subset_id), [
              ...(varsBy.get(str(v.subset_id)) ?? []),
              {
                id: str(v.id),
                name,
                secret: false,
                value: null,
                disabled: true,
                disabledAt: iso(v.deleted_at)
              }
            ])
            continue
          }
          // The list shows a value without a press on Show only when the shared allowlist (a public prefix or a plain name like
          // NODE_ENV, nothing secret in the name or the shape) AND the stricter second filter both agree. Anything doubtful, and any
          // value that will not open, stays hidden: no value in the answer, and the page asks for it with Show.
          let secret = !mayShowName(name)
          let value: string | null = null
          if (!secret && key.ok) {
            try {
              value = decryptPassword(key.key, str(v.value_sealed))
            } catch {
              value = null
            }
            if (value !== null && !(mayShowValue(name, value) && mayListValue(name, value))) {
              secret = true
              value = null
            }
          }
          const sid = str(v.subset_id)
          varsBy.set(sid, [...(varsBy.get(sid) ?? []), { id: str(v.id), name, secret, value }])
        }
        const pc = pcLabel()
        return {
          codebaseId: cb,
          sections,
          links: links
            .filter((l) => isSection(l.section))
            .map((l) => {
              const a = accountOf.get(str(l.id))
              return {
                id: str(l.id),
                section: l.section as TabSection,
                label: str(l.label),
                url: webAddress(str(l.url)),
                description: str(l.description),
                platformId: a?.pid ?? null,
                accountName: a?.name ?? null,
                accountPlatform: a?.platform ?? null,
                accountEmail: a?.email ?? null,
                ...(l.deleted_at == null
                  ? {}
                  : { disabled: true as const, disabledAt: iso(l.deleted_at) })
              }
            }),
          subsets: subs.map((s) => ({
            id: str(s.id),
            name: str(s.name),
            vars: s.deleted_at == null ? (varsBy.get(str(s.id)) ?? []) : [],
            ...(s.deleted_at == null
              ? {}
              : { disabled: true as const, disabledAt: iso(s.deleted_at) })
          })),
          keyOk: key.ok,
          ...(pc === null ? {} : { pc })
        }
      })
    }
  }
}
