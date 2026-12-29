import { apiError } from '../accounts-projects/errors'
import {
  checkSubsetName,
  checkVarName,
  checkVarValue
} from '../../shared/accounts-tabs/codebase-tabs'
import { ENV_PASTE_MAX_VARS } from '../../shared/accounts-tabs/env-paste'
import { decryptPassword, encryptPassword } from './crypto-v1'
import {
  NAME_TAKEN,
  NO_ROW,
  NOT_DISABLED,
  str,
  uuid,
  type TabsContext
} from './codebase-tabs-context'
import type { Row } from './sql-facade'

/** Variables of an environment set: sealed on the way in, opened only by an explicit reveal. */
export function createTabsEnv(ctx: TabsContext) {
  const { o, run, runRead, need, keyOrRefuse, codebaseOr404 } = ctx
  return {
    /**
     * Adds a variable to a subset. The value is sealed before it is written. A name that is taken by a live variable is refused; a name whose
     * variable was deleted is brought back with the new value (so there is never a second row with the same name).
     */
    async addVar(person: string, subsetId: string, input: unknown): Promise<{ id: string }> {
      const id = uuid(subsetId)
      if (!id) {
        throw apiError(400, 'That subset id is not valid.')
      }
      const r = (typeof input === 'object' && input !== null ? input : {}) as Record<
        string,
        unknown
      >
      const name = need(checkVarName(r.name))
      const value = need(checkVarValue(r.value ?? ''))
      const key = await keyOrRefuse()
      const sealed = encryptPassword(key, value)
      return run(person, async (tx) => {
        const sub: Row[] =
          await tx`select id from sad.account_env_subset where id = ${id} and deleted_at is null`
        if (sub.length === 0) {
          throw apiError(404, NO_ROW)
        }
        const live: Row[] =
          await tx`select id from sad.account_env_var where subset_id = ${id} and name = ${name} and deleted_at is null`
        if (live.length > 0) {
          throw apiError(409, NAME_TAKEN)
        }
        const back: Row[] =
          await tx`update sad.account_env_var set deleted_at = null, value_sealed = ${sealed}, updated_at = now() where subset_id = ${id} and name = ${name} and deleted_at is not null returning id`
        if (back.length > 0) {
          return { id: str(back[0].id) }
        }
        const made: Row[] =
          await tx`insert into sad.account_env_var (owner_id, subset_id, name, value_sealed) values (${person}, ${id}, ${name}, ${sealed}) returning id`
        return { id: str(made[0]?.id) }
      })
    },

    /**
     * adds one variable or many to the set called `environment` (Dev, Prod, Preview or their own name), making the set when it is not there yet. A name
     * that a live variable of that set already has is left as it is and reported (never overwritten: changing a value is Edit's job). One transaction: all of it or none. Values are sealed before they are
     * written. WHAT COMES BACK IS NAMES AND COUNTS ONLY, never a value; a name that cannot be used is reported by its place in the list, not by its text.
     */
    async addEnv(
      person: string,
      codebaseId: string,
      input: unknown
    ): Promise<{
      subsetId: string
      created: boolean
      added: string[]
      skipped: { name: string; why: string }[]
    }> {
      const cb = uuid(codebaseId)
      if (!cb) {
        throw apiError(400, 'That codebase id is not valid.')
      }
      const { environment: wanted, vars: given } = (
        typeof input === 'object' && input !== null ? input : {}
      ) as { environment?: unknown; vars?: unknown }
      const environment = need(checkSubsetName(wanted))
      const list = Array.isArray(given) ? given : []
      if (list.length === 0) {
        throw apiError(400, 'There is nothing to add.')
      }
      if (list.length > ENV_PASTE_MAX_VARS) {
        throw apiError(400, `At most ${ENV_PASTE_MAX_VARS} variables at a time.`)
      }
      const skipped: { name: string; why: string }[] = []
      const usable: { name: string; value: string }[] = []
      const seen = new Set<string>()
      list.forEach((item, i) => {
        const o = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>
        const n = checkVarName(o.name)
        if (!n.ok) {
          return void skipped.push({ name: `#${i + 1}`, why: n.message })
        }
        const v = checkVarValue(o.value ?? '')
        if (!v.ok) {
          return void skipped.push({ name: n.value, why: v.message })
        }
        if (seen.has(n.value)) {
          return void skipped.push({ name: n.value, why: 'given twice' })
        }
        seen.add(n.value)
        usable.push({ name: n.value, value: v.value })
      })
      if (usable.length === 0) {
        throw apiError(
          400,
          `None of the variables can be used (${skipped.map((s) => `${s.name}: ${s.why}`).join('; ')}).`
        )
      }
      const key = await keyOrRefuse()
      return run(person, async (tx) => {
        await codebaseOr404(tx, cb)
        const found: Row[] =
          await tx`select id from sad.account_env_subset where codebase_id = ${cb} and deleted_at is null and lower(name) = lower(${environment}) order by sort_order, created_at limit 1`
        let subsetId = found.length > 0 ? str(found[0].id) : ''
        let created = false
        if (!subsetId) {
          const next: Row[] =
            await tx`select coalesce(max(sort_order), 0) + 1 as n from sad.account_env_subset where codebase_id = ${cb}`
          const made: Row[] =
            await tx`insert into sad.account_env_subset (owner_id, codebase_id, name, sort_order) values (${person}, ${cb}, ${environment}, ${Number(next[0]?.n ?? 1)}) returning id`
          subsetId = str(made[0]?.id)
          created = true
        }
        const live: Row[] =
          await tx`select name from sad.account_env_var where subset_id = ${subsetId} and deleted_at is null`
        const taken = new Set(live.map((x) => str(x.name)))
        const added: string[] = []
        for (const { name, value } of usable) {
          if (taken.has(name)) {
            skipped.push({ name, why: 'already in this set' })
            continue
          }
          const sealed = encryptPassword(key, value)
          const back: Row[] =
            await tx`update sad.account_env_var set deleted_at = null, value_sealed = ${sealed}, updated_at = now() where subset_id = ${subsetId} and name = ${name} and deleted_at is not null returning id`
          if (back.length === 0) {
            await tx`insert into sad.account_env_var (owner_id, subset_id, name, value_sealed) values (${person}, ${subsetId}, ${name}, ${sealed})`
          }
          added.push(name)
        }
        return { subsetId, created, added, skipped }
      })
    },

    /** Changes a variable's name and/or value (a value left out keeps the old one). */
    async updateVar(
      person: string,
      varId: string,
      input: unknown
    ): Promise<{ ok: true; id: string }> {
      const id = uuid(varId)
      if (!id) {
        throw apiError(400, 'That variable id is not valid.')
      }
      const r = (typeof input === 'object' && input !== null ? input : {}) as Record<
        string,
        unknown
      >
      const name = r.name === undefined ? null : need(checkVarName(r.name))
      const value = r.value === undefined ? null : need(checkVarValue(r.value))
      const sealed = value === null ? null : encryptPassword(await keyOrRefuse(), value)
      return run(person, async (tx) => {
        const cur: Row[] =
          await tx`select id, name, subset_id, value_sealed from sad.account_env_var where id = ${id} and deleted_at is null`
        if (cur.length === 0) {
          throw apiError(404, NO_ROW)
        }
        const row = cur[0]
        const finalName = name ?? str(row.name)
        const finalSealed = sealed ?? str(row.value_sealed)
        if (name !== null && name !== str(row.name)) {
          const live: Row[] =
            await tx`select id from sad.account_env_var where subset_id = ${row.subset_id} and name = ${name} and deleted_at is null`
          if (live.length > 0) {
            throw apiError(409, NAME_TAKEN)
          }
          // A deleted variable with the new name is brought back with this value; this row goes to the deleted state (no second row with one name).
          const back: Row[] =
            await tx`select id from sad.account_env_var where subset_id = ${row.subset_id} and name = ${name} and deleted_at is not null`
          if (back.length > 0) {
            await tx`update sad.account_env_var set deleted_at = null, value_sealed = ${finalSealed}, updated_at = now() where id = ${back[0].id}`
            await tx`update sad.account_env_var set deleted_at = now(), updated_at = now() where id = ${id}`
            return { ok: true as const, id: str(back[0].id) }
          }
        }
        await (sealed === null
          ? tx`update sad.account_env_var set name = ${finalName}, updated_at = now() where id = ${id}`
          : tx`update sad.account_env_var set name = ${finalName}, value_sealed = ${finalSealed}, updated_at = now() where id = ${id}`)
        return { ok: true as const, id }
      })
    },

    /** Disable a variable: it stays in the database, sealed, with deleted_at set (the one marker); it has no Show, Copy, Edit or Deliver until it is enabled, and its name is free for an add (which brings this row back). */
    async disableVar(person: string, varId: string): Promise<{ ok: true }> {
      const id = uuid(varId)
      if (!id) {
        throw apiError(400, 'That variable id is not valid.')
      }
      return run(person, async (tx) => {
        const rows: Row[] =
          await tx`update sad.account_env_var set deleted_at = now(), updated_at = now() where id = ${id} and deleted_at is null returning id`
        if (rows.length === 0) {
          throw apiError(404, NO_ROW)
        }
        return { ok: true as const }
      })
    },

    /**
     * Enable a disabled variable again, as it was (its sealed value is not touched). Only inside a LIVE set: a variable of a disabled set is enabled by enabling the set. There is no name clash to refuse: the name is
     * unique per set over ALL rows (0006), and adding a disabled name brings that same row back.
     */
    async enableVar(person: string, varId: string): Promise<{ ok: true }> {
      const id = uuid(varId)
      if (!id) {
        throw apiError(400, 'That variable id is not valid.')
      }
      return run(person, async (tx) => {
        const rows: Row[] =
          await tx`update sad.account_env_var v set deleted_at = null, updated_at = now() from sad.account_env_subset s where v.id = ${id} and v.deleted_at is not null and s.id = v.subset_id and s.deleted_at is null returning v.id`
        if (rows.length === 0) {
          throw apiError(404, NOT_DISABLED)
        }
        return { ok: true as const }
      })
    },

    /** The one way a secret value leaves the server: when the owner asks for it (reveal). One line is logged (who, which row, when), never the value. */
    async reveal(person: string, varId: string, how?: { by?: string }): Promise<{ value: string }> {
      const id = uuid(varId)
      if (!id) {
        throw apiError(400, 'That variable id is not valid.')
      }
      const key = await keyOrRefuse()
      const out = await runRead(person, async (tx) => {
        const rows: Row[] =
          await tx`select value_sealed from sad.account_env_var where id = ${id} and deleted_at is null`
        if (rows.length === 0) {
          throw apiError(404, NO_ROW)
        }
        try {
          return { value: decryptPassword(key, str(rows[0].value_sealed)) }
        } catch {
          throw apiError(500, 'That value could not be opened with the key on this computer.')
        }
      })
      // The reveal is logged: who, which row, when. Never the value.
      o.log?.info?.(
        `environment variable revealed: row ${id} by ${how?.by ?? person} at ${new Date().toISOString()}`
      )
      return out
    },

    /**
     * "show all" (the owner's own choice): the values of ONE set in one call, for the owner's own tap on "Show all" (or the device setting that taps for him).
     * Keyed by the variable's id; a value that will not open is listed in `unreadable`, never described. Like reveal it is humanOnly, and it is logged as one line (who, which set, how many), never a value.
     */
    async revealSet(
      person: string,
      subsetId: string,
      how?: { by?: string }
    ): Promise<{ values: Record<string, string>; unreadable: string[] }> {
      const id = uuid(subsetId)
      if (!id) {
        throw apiError(400, 'That subset id is not valid.')
      }
      const key = await keyOrRefuse()
      const out = await runRead(person, async (tx) => {
        const sub: Row[] =
          await tx`select id from sad.account_env_subset where id = ${id} and deleted_at is null`
        if (sub.length === 0) {
          throw apiError(404, NO_ROW)
        }
        const rows: Row[] =
          await tx`select id, value_sealed from sad.account_env_var where subset_id = ${id} and deleted_at is null`
        const values: Record<string, string> = {}
        const unreadable: string[] = []
        for (const r of rows) {
          try {
            values[str(r.id)] = decryptPassword(key, str(r.value_sealed))
          } catch {
            unreadable.push(str(r.id))
          }
        }
        return { values, unreadable }
      })
      o.log?.info?.(
        `environment set revealed: set ${id} by ${how?.by ?? person} at ${new Date().toISOString()}: ${Object.keys(out.values).length} values`
      )
      return out
    }
  }
}
