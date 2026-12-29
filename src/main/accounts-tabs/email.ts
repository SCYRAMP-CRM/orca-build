import { safeEmailRows, type EmailAccountsAnswer } from '../../shared/accounts-tabs/email-accounts'
import type { DbSource } from './db-source'
import type { Row } from './sql-facade'

// the Accounts page's Email tab, read from the records database (schema sad). Only SELECTs, each inside a transaction that first says who is asking
// (set_config app.person_id, bound as a parameter, never glued into the text), so the database's own row-level security decides what that person sees. The rows go through shared/email-accounts.ts's
// whitelist on the way out. A connection is opened for the call and ended after it. Failures become plain reasons (never the error's text, the host, the login or the password) and only a code is logged.

export type AccountsEmailOptions = {
  source: DbSource
  log?: { warn(message: string): void }
}

export function createAccountsEmail(o: AccountsEmailOptions) {
  return {
    /**
     * The email accounts `person` may see. Slice D (disable, never delete): a switched-off (disabled) account is not in the list unless `disabled` is asked for (the page's "Show disabled"); with it every account comes back, a disabled one marked
     * `isDisabled` and carrying `disabledAt`. An account an older version soft-deleted (deleted_at) is a disabled one too: nothing is converted, it simply reads as disabled.
     */
    async list(person: string, opts: { disabled?: boolean } = {}): Promise<EmailAccountsAnswer> {
      try {
        const { mails, uses } = await o.source.transaction(
          person,
          async (tx) => {
            const mails: Row[] =
              opts.disabled === true
                ? await tx`select id, address, recovery_email, phone, description, has_password, is_disabled, source_updated_at, authenticator_email, authenticator_app, authenticator_note, deleted_at, updated_at from sad.account_email order by (is_disabled or deleted_at is not null), address limit 501`
                : await tx`select id, address, recovery_email, phone, description, has_password, is_disabled, source_updated_at, authenticator_email, authenticator_app, authenticator_note, deleted_at, updated_at from sad.account_email where deleted_at is null and is_disabled = false order by address limit 501`
            const uses: Row[] =
              await tx`select email_id, used_for from sad.account_email_use where gone_from_source = false order by email_id, sort_order limit 6000`
            return { mails, uses }
          },
          false
        )
        const byEmail = new Map<string, { usedFor: unknown }[]>()
        for (const u of uses) {
          const key = String(u.email_id)
          byEmail.set(key, [...(byEmail.get(key) ?? []), { usedFor: u.used_for }])
        }
        const accounts = safeEmailRows(
          mails.map((m) => ({
            id: String(m.id),
            address: m.address,
            recoveryEmail: m.recovery_email,
            phone: m.phone,
            description: m.description,
            hasPassword: m.has_password === true,
            isDisabled: m.is_disabled === true || m.deleted_at != null,
            disabledAt: m.deleted_at ?? m.updated_at,
            updatedAt: m.source_updated_at,
            uses: byEmail.get(String(m.id)) ?? [],
            authenticatorEmail: m.authenticator_email,
            authenticatorApp: m.authenticator_app,
            authenticatorNote: m.authenticator_note
          }))
        )
        return { connected: true, accounts: accounts ?? [] }
      } catch (e) {
        return o.source.notConnected(e)
      }
    }
  }
}

export type AccountsEmail = ReturnType<typeof createAccountsEmail>
