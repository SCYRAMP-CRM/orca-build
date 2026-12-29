import {
  AUTHENTICATOR_APPS,
  AUTHENTICATOR_LIMITS
} from '../../../../shared/accounts-tabs/authenticator'
import type { EmailAccountRow } from '../../../../shared/accounts-tabs/email-accounts'

const fieldClass =
  'h-9 min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring'

export interface AuthenticatorValue {
  email: string
  app: string
  note: string
}

export function AuthenticatorFields({
  value,
  onChange,
  emails
}: {
  value: AuthenticatorValue
  onChange: (v: AuthenticatorValue) => void
  emails: EmailAccountRow[] | null
}) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-hairline p-3 text-caption text-body">
      <legend className="px-1">Authenticator (optional)</legend>
      <p className="text-body-sm text-body">
        Which email account's authenticator app holds this account's 2FA codes. Never the secret or
        a code.
      </p>
      <label className="flex flex-col gap-1">
        Authenticator on (email account)
        <select
          className={fieldClass}
          value={value.email}
          onChange={(e) => onChange({ ...value, email: e.target.value })}
          aria-label="Authenticator on"
        >
          <option value="">None</option>
          {(emails ?? []).map((a) => (
            <option key={a.id} value={a.address}>
              {a.address}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        App
        <select
          className={fieldClass}
          value={value.app}
          onChange={(e) => onChange({ ...value, app: e.target.value })}
          aria-label="Authenticator app"
        >
          <option value="">None</option>
          {AUTHENTICATOR_APPS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        Device note (optional)
        <input
          className={fieldClass}
          value={value.note}
          maxLength={AUTHENTICATOR_LIMITS.note}
          onChange={(e) => onChange({ ...value, note: e.target.value })}
          placeholder="For example: my phone"
        />
      </label>
    </fieldset>
  )
}
