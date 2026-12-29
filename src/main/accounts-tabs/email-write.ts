/* oxlint-disable unicorn/prefer-ternary -- the statements differ only in their columns; one reads better than a ternary of two queries */
import { apiError } from '../accounts-projects/errors'
import {
  checkAuthenticator,
  type AuthenticatorInput
} from '../../shared/accounts-tabs/authenticator'
import {
  checkEmailEdit,
  type Checked,
  type EmailEditInput
} from '../../shared/accounts-tabs/email-edit'
import { decryptPassword, encryptPassword, passwordMac } from './crypto-v1'
import type { DbSource } from './db-source'
import type { Row, Tx } from './sql-facade'

// the email edit modal's writes, through the app's own agent routes only, into the records database (schema sad,
// the records database's own migrations). Owner only: the person the agent says is asking, checked by the database's rules as well. DISABLE, NEVER DELETE (slice D): an account is
// disabled (is_disabled) and enabled again; nothing is removed. A password is sealed here (the same code and key as the Accounts passwords) and is never read back: the login has no
// right to read the sealed columns.
export type AccountsEmailWriteOptions = {
  source: DbSource
  log?: { warn(message: string): void; info?(message: string): void }
}

const UUID = /^[0-9a-f-]{36}$/i
const NO_ROW = 'That email account is not there any more.'
const KEY_MISSING =
  'The key file for the Accounts passwords is not on this PC, so a password cannot be saved. Nothing was changed.'

function need<T>(c: Checked<T>): T {
  if (!c.ok) {
    throw apiError(400, c.message)
  }
  return c.value
}

export function createAccountsEmailWrite(o: AccountsEmailWriteOptions) {
  const run = <T>(person: string, fn: (tx: Tx) => Promise<T>): Promise<T> =>
    o.source.transaction(person, fn, true)

  /** The sealed password and its fingerprint, or nulls when no new password was given. The key is needed only for a password. */
  function sealed(password: string | null): { enc: string; mac: string } | null {
    if (password === null) {
      return null
    }
    const k = o.source.keyCached()
    if (!k.ok) {
      throw apiError(503, KEY_MISSING)
    }
    return { enc: encryptPassword(k.key, password), mac: passwordMac(k.key, password) }
  }

  async function ownedLive(tx: Tx, id: string): Promise<string> {
    const rows: Row[] =
      await tx`select source from sad.account_email where id = ${id} and deleted_at is null`
    if (rows.length === 0) {
      throw apiError(404, NO_ROW)
    }
    return String(rows[0].source)
  }

  return {
    /** A new email account, made in the app (source 'app'). */
    async create(person: string, raw: unknown): Promise<{ id: string }> {
      const v: EmailEditInput = need(checkEmailEdit(raw))
      const a: AuthenticatorInput = need(checkAuthenticator(raw))
      const s = sealed(v.password)
      return run(person, async (tx) => {
        const made: Row[] =
          await tx`insert into sad.account_email (owner_id, source, address, recovery_email, phone, description, has_password, password_enc, password_mac, is_disabled, authenticator_email, authenticator_app, authenticator_note)
          values (${person}, 'app', ${v.address}, ${v.recoveryEmail}, ${v.phone}, ${v.note}, ${s !== null}, ${s?.enc ?? null}, ${s?.mac ?? null}, ${v.disabled}, ${a.authenticatorEmail}, ${a.authenticatorApp}, ${a.authenticatorNote}) returning id`
        return { id: String(made[0]?.id) }
      })
    },

    /** Changes an account made in the app. A password left empty keeps the stored one. */
    async update(person: string, id: string, raw: unknown): Promise<{ ok: true }> {
      if (!UUID.test(id)) {
        throw apiError(400, 'That email account id is not valid.')
      }
      const v = need(checkEmailEdit(raw))
      const a: AuthenticatorInput = need(checkAuthenticator(raw))
      const s = sealed(v.password)
      return run(person, async (tx) => {
        await ownedLive(tx, id)
        if (s) {
          if (v.keepNote) {
            await tx`update sad.account_email set address = ${v.address}, recovery_email = ${v.recoveryEmail}, phone = ${v.phone}, is_disabled = ${v.disabled},
            has_password = true, password_enc = ${s.enc}, password_mac = ${s.mac}, app_touched_at = now(), updated_at = now() where id = ${id} and deleted_at is null`
          } else {
            await tx`update sad.account_email set address = ${v.address}, recovery_email = ${v.recoveryEmail}, phone = ${v.phone}, description = ${v.note}, is_disabled = ${v.disabled},
            has_password = true, password_enc = ${s.enc}, password_mac = ${s.mac}, app_touched_at = now(), updated_at = now() where id = ${id} and deleted_at is null`
          }
        } else if (v.keepNote) {
          await tx`update sad.account_email set address = ${v.address}, recovery_email = ${v.recoveryEmail}, phone = ${v.phone}, is_disabled = ${v.disabled}, app_touched_at = now(), updated_at = now()
            where id = ${id} and deleted_at is null`
        } else {
          await tx`update sad.account_email set address = ${v.address}, recovery_email = ${v.recoveryEmail}, phone = ${v.phone}, description = ${v.note}, is_disabled = ${v.disabled}, app_touched_at = now(), updated_at = now()
            where id = ${id} and deleted_at is null`
        }
        // the authenticator (which email account holds its 2FA codes, the app, the device note). Never a secret or a code: none is accepted here.
        await tx`update sad.account_email set authenticator_email = ${a.authenticatorEmail}, authenticator_app = ${a.authenticatorApp}, authenticator_note = ${a.authenticatorNote}
          where id = ${id} and deleted_at is null`
        return { ok: true as const }
      })
    },

    /**
     * Reveal: the stored password of one of the owner's rows, decrypted HERE (the browser gets it for this reveal only). The reveal is logged: who, which row, when.
     * The password itself is never logged.
     */
    async reveal(person: string, id: string): Promise<{ password: string }> {
      if (!UUID.test(id)) {
        throw apiError(400, 'That email account id is not valid.')
      }
      const k = o.source.keyCached()
      if (!k.ok) {
        throw apiError(503, KEY_MISSING)
      }
      const out = await run(person, async (tx) => {
        const rows: Row[] =
          await tx`select password_enc from sad.account_email where id = ${id} and deleted_at is null`
        if (rows.length === 0) {
          throw apiError(404, NO_ROW)
        }
        const sealedText = rows[0].password_enc
        if (typeof sealedText !== 'string' || sealedText === '') {
          throw apiError(404, 'No password is stored for this account.')
        }
        try {
          return { password: decryptPassword(k.key, sealedText) }
        } catch {
          throw apiError(500, 'That password could not be opened with the key on this PC.')
        }
      })
      o.log?.info?.(
        `email password revealed: row ${id} by ${person} at ${new Date().toISOString()}`
      )
      return out
    },

    /**
     * Disable (slice D, DISABLE NEVER DELETE): the account is switched off, with the one marker this table already has (is_disabled: the "Switched off" toggle of the edit window is the same state). It leaves the lists unless
     * "Show disabled" asks for it. Nothing is removed and nothing is stamped deleted.
     */
    async disable(person: string, id: string): Promise<{ ok: true }> {
      if (!UUID.test(id)) {
        throw apiError(400, 'That email account id is not valid.')
      }
      return run(person, async (tx) => {
        await ownedLive(tx, id)
        await tx`update sad.account_email set is_disabled = true, app_touched_at = now(), updated_at = now() where id = ${id} and deleted_at is null`
        return { ok: true as const }
      })
    },

    /** Enable: switched on again. An account an older version soft-deleted is a disabled one too: enabling it clears BOTH marks, so it is back exactly as it was. */
    async enable(person: string, id: string): Promise<{ ok: true }> {
      if (!UUID.test(id)) {
        throw apiError(400, 'That email account id is not valid.')
      }
      return run(person, async (tx) => {
        const rows: Row[] = await tx`select source from sad.account_email where id = ${id}`
        if (rows.length === 0) {
          throw apiError(404, NO_ROW)
        }
        await tx`update sad.account_email set is_disabled = false, deleted_at = null, app_touched_at = now(), updated_at = now() where id = ${id}`
        return { ok: true as const }
      })
    }
  }
}

export type AccountsEmailWrite = ReturnType<typeof createAccountsEmailWrite>
