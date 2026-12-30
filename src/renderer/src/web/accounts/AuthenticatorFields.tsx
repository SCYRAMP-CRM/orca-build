import {
  AUTHENTICATOR_APPS,
  AUTHENTICATOR_LIMITS
} from '../../../../shared/accounts-tabs/authenticator'
import type { EmailAccountRow } from '../../../../shared/accounts-tabs/email-accounts'
import { useTranslate } from '@/i18n/use-translate'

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
  const t = useTranslate()
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-hairline p-3 text-caption text-body">
      <legend className="px-1">
        {t('auto.web.accounts.AuthenticatorFields.b8b9a953e9', 'Authenticator (optional)')}
      </legend>
      <p className="text-body-sm text-body">
        {t(
          'auto.web.accounts.AuthenticatorFields.b8d7385ecf',
          "Which email account's authenticator app holds this account's 2FA codes. Never the secret or a code."
        )}
      </p>
      <label className="flex flex-col gap-1">
        {t('auto.web.accounts.AuthenticatorFields.85ffcddd95', 'Authenticator on (email account)')}
        <select
          className={fieldClass}
          value={value.email}
          onChange={(e) => onChange({ ...value, email: e.target.value })}
          aria-label={t('auto.web.accounts.AuthenticatorFields.1444987bbd', 'Authenticator on')}
        >
          <option value="">{t('auto.web.accounts.AuthenticatorFields.1c09f1eee3', 'None')}</option>
          {(emails ?? []).map((a) => (
            <option key={a.id} value={a.address}>
              {a.address}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        {t('auto.web.accounts.AuthenticatorFields.a89383159b', 'App')}
        <select
          className={fieldClass}
          value={value.app}
          onChange={(e) => onChange({ ...value, app: e.target.value })}
          aria-label={t('auto.web.accounts.AuthenticatorFields.f678ad5303', 'Authenticator app')}
        >
          <option value="">{t('auto.web.accounts.AuthenticatorFields.1c09f1eee3', 'None')}</option>
          {AUTHENTICATOR_APPS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        {t('auto.web.accounts.AuthenticatorFields.70bf873e24', 'Device note (optional)')}
        <input
          className={fieldClass}
          value={value.note}
          maxLength={AUTHENTICATOR_LIMITS.note}
          onChange={(e) => onChange({ ...value, note: e.target.value })}
          placeholder={t(
            'auto.web.accounts.AuthenticatorFields.1e533e72ba',
            'For example: my phone'
          )}
        />
      </label>
    </fieldset>
  )
}
