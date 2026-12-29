import { apiError } from '../accounts-projects/errors'
import {
  checkDescription,
  checkLink,
  checkSubsetName,
  isSection,
  type TabSection
} from '../../shared/accounts-tabs/codebase-tabs'
import {
  NO_ROW,
  NOT_DISABLED,
  SET_NAME_TAKEN,
  str,
  uuid,
  type TabsContext
} from './codebase-tabs-context'
import type { Row } from './sql-facade'

/** Section notes, links and environment sets: add, rename, disable, enable. Nothing is deleted. */
export function createTabsEdit(ctx: TabsContext) {
  const { run, need, accountChoice, ownedLiveAccount, codebaseOr404 } = ctx
  return {
    /** The description of one section (empty clears it). */
    async setSection(
      person: string,
      codebaseId: string,
      section: unknown,
      description: unknown
    ): Promise<{ section: TabSection; description: string }> {
      const cb = uuid(codebaseId)
      if (!cb) {
        throw apiError(400, 'That codebase id is not valid.')
      }
      if (!isSection(section)) {
        throw apiError(400, 'The section is BE, FE, Deployment or Database.')
      }
      const text = need(checkDescription(description))
      return run(person, async (tx) => {
        await codebaseOr404(tx, cb)
        const upd: Row[] =
          await tx`update sad.account_codebase_section set description = ${text}, updated_at = now() where codebase_id = ${cb} and section = ${section} returning id`
        if (upd.length === 0) {
          await tx`insert into sad.account_codebase_section (owner_id, codebase_id, section, description) values (${person}, ${cb}, ${section}, ${text})`
        }
        return { section, description: text }
      })
    },

    async addLink(person: string, codebaseId: string, input: unknown): Promise<{ id: string }> {
      const cb = uuid(codebaseId)
      if (!cb) {
        throw apiError(400, 'That codebase id is not valid.')
      }
      const r = input as Record<string, unknown>
      if (!isSection(r?.section)) {
        throw apiError(400, 'The section is BE, FE, Deployment or Database.')
      }
      const link = need(checkLink(input))
      const section = r.section
      const account = accountChoice(r)
      return run(person, async (tx) => {
        await codebaseOr404(tx, cb)
        if (account.id !== null) {
          await ownedLiveAccount(tx, account.id)
        }
        const next: Row[] =
          await tx`select coalesce(max(sort_order), 0) + 1 as n from sad.account_codebase_link where codebase_id = ${cb} and section = ${section}`
        // Without an account the statement is the one that has always run (it works before migration 0013); with one, the platform_id column is written.
        const made: Row[] =
          account.id === null
            ? await tx`insert into sad.account_codebase_link (owner_id, codebase_id, section, label, url, description, sort_order) values (${person}, ${cb}, ${section}, ${link.label}, ${link.url}, ${link.description}, ${Number(next[0]?.n ?? 1)}) returning id`
            : await tx`insert into sad.account_codebase_link (owner_id, codebase_id, section, label, url, description, sort_order, platform_id) values (${person}, ${cb}, ${section}, ${link.label}, ${link.url}, ${link.description}, ${Number(next[0]?.n ?? 1)}, ${account.id}) returning id`
        return { id: str(made[0]?.id) }
      })
    },

    async updateLink(person: string, linkId: string, input: unknown): Promise<{ ok: true }> {
      const id = uuid(linkId)
      if (!id) {
        throw apiError(400, 'That link id is not valid.')
      }
      const link = need(checkLink(input))
      const account = accountChoice(input as Record<string, unknown>)
      return run(person, async (tx) => {
        if (account.id !== null) {
          await ownedLiveAccount(tx, account.id)
        }
        // The account is written only when the form sends one (picked or cleared): an edit without it never touches the column (so it works before 0013).
        const rows: Row[] = account.sent
          ? await tx`update sad.account_codebase_link set label = ${link.label}, url = ${link.url}, description = ${link.description}, platform_id = ${account.id}, updated_at = now() where id = ${id} and deleted_at is null returning id`
          : await tx`update sad.account_codebase_link set label = ${link.label}, url = ${link.url}, description = ${link.description}, updated_at = now() where id = ${id} and deleted_at is null returning id`
        if (rows.length === 0) {
          throw apiError(404, NO_ROW)
        }
        return { ok: true as const }
      })
    },

    /** Disable a link: the row stays in the database with deleted_at set (the one marker); the page no longer shows it unless "Show disabled" asks. */
    async disableLink(person: string, linkId: string): Promise<{ ok: true }> {
      const id = uuid(linkId)
      if (!id) {
        throw apiError(400, 'That link id is not valid.')
      }
      return run(person, async (tx) => {
        const rows: Row[] =
          await tx`update sad.account_codebase_link set deleted_at = now(), updated_at = now() where id = ${id} and deleted_at is null returning id`
        if (rows.length === 0) {
          throw apiError(404, NO_ROW)
        }
        return { ok: true as const }
      })
    },

    /** Enable a disabled link again (a link an older version soft-deleted is a disabled one too). */
    async enableLink(person: string, linkId: string): Promise<{ ok: true }> {
      const id = uuid(linkId)
      if (!id) {
        throw apiError(400, 'That link id is not valid.')
      }
      return run(person, async (tx) => {
        const rows: Row[] =
          await tx`update sad.account_codebase_link set deleted_at = null, updated_at = now() where id = ${id} and deleted_at is not null returning id`
        if (rows.length === 0) {
          throw apiError(404, NOT_DISABLED)
        }
        return { ok: true as const }
      })
    },

    async addSubset(person: string, codebaseId: string, name: unknown): Promise<{ id: string }> {
      const cb = uuid(codebaseId)
      if (!cb) {
        throw apiError(400, 'That codebase id is not valid.')
      }
      const n = need(checkSubsetName(name))
      return run(person, async (tx) => {
        await codebaseOr404(tx, cb)
        const next: Row[] =
          await tx`select coalesce(max(sort_order), 0) + 1 as n from sad.account_env_subset where codebase_id = ${cb}`
        const made: Row[] =
          await tx`insert into sad.account_env_subset (owner_id, codebase_id, name, sort_order) values (${person}, ${cb}, ${n}, ${Number(next[0]?.n ?? 1)}) returning id`
        return { id: str(made[0]?.id) }
      })
    },

    async renameSubset(person: string, subsetId: string, name: unknown): Promise<{ ok: true }> {
      const id = uuid(subsetId)
      if (!id) {
        throw apiError(400, 'That subset id is not valid.')
      }
      const n = need(checkSubsetName(name))
      return run(person, async (tx) => {
        const rows: Row[] =
          await tx`update sad.account_env_subset set name = ${n}, updated_at = now() where id = ${id} and deleted_at is null returning id`
        if (rows.length === 0) {
          throw apiError(404, NO_ROW)
        }
        return { ok: true as const }
      })
    },

    /** Disable a set. Its variables are NOT touched (no cascade): they leave the page with the set because a read lists the variables of live sets only, and they come back as they were when the set is enabled. */
    async disableSubset(person: string, subsetId: string): Promise<{ ok: true }> {
      const id = uuid(subsetId)
      if (!id) {
        throw apiError(400, 'That subset id is not valid.')
      }
      return run(person, async (tx) => {
        const rows: Row[] =
          await tx`update sad.account_env_subset set deleted_at = now(), updated_at = now() where id = ${id} and deleted_at is null returning id`
        if (rows.length === 0) {
          throw apiError(404, NO_ROW)
        }
        return { ok: true as const }
      })
    },

    /**
     * Enable a disabled set. Refused in plain words when a LIVE set of the same codebase now has the same name (compared the way the Env tab's add compares: ignoring case). A set an older version soft-deleted took ITS variables
     * with it, stamped with the very same time: those come back with it (and only those: a variable that was disabled on its own stays disabled).
     */
    async enableSubset(person: string, subsetId: string): Promise<{ ok: true }> {
      const id = uuid(subsetId)
      if (!id) {
        throw apiError(400, 'That subset id is not valid.')
      }
      return run(person, async (tx) => {
        const me: Row[] =
          await tx`select codebase_id, name from sad.account_env_subset where id = ${id} and deleted_at is not null`
        if (me.length === 0) {
          throw apiError(404, NOT_DISABLED)
        }
        const clash: Row[] =
          await tx`select id from sad.account_env_subset where codebase_id = ${me[0].codebase_id} and deleted_at is null and lower(name) = lower(${str(me[0].name)})`
        if (clash.length > 0) {
          throw apiError(409, SET_NAME_TAKEN)
        }
        // before the set's own mark is cleared (they are compared with it): the variables an older version stamped with the set's time
        await tx`update sad.account_env_var v set deleted_at = null, updated_at = now() from sad.account_env_subset s where s.id = ${id} and v.subset_id = s.id and v.deleted_at = s.deleted_at`
        await tx`update sad.account_env_subset set deleted_at = null, updated_at = now() where id = ${id}`
        return { ok: true as const }
      })
    }
  }
}
