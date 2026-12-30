import { useContext, useEffect, useRef } from 'react'
import { platformHintFor } from '../../../../shared/accounts-tabs/codebase-tabs'
import { LinkAccountsContext } from './link-account-context'
import { useTranslate } from '@/i18n/use-translate'

const ADD = '__add__'
const fieldClass =
  'h-9 min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring'

export function AccountPick({
  pickKey,
  id,
  url,
  value,
  onChange
}: {
  pickKey: string
  id: string
  url: string
  value: string | null
  onChange: (id: string | null) => void
}) {
  const t = useTranslate()
  const { accounts, addAccount, register } = useContext(LinkAccountsContext)
  // The picker takes a new account from the Add form (through the registry, not through state set in an effect).
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  })
  useEffect(() => register(pickKey, (id) => onChangeRef.current(id)), [pickKey, register])
  const hint = platformHintFor(url)
  const sorted = [...(accounts ?? [])].sort(
    (a, b) =>
      Number(b.platformName === hint) - Number(a.platformName === hint) ||
      (a.name ?? '').localeCompare(b.name ?? '')
  )
  return (
    <label className="flex flex-col gap-1 text-caption text-body sm:col-span-2">
      {t('auto.web.accounts.LinkAccount.db1a77d3d7', 'Account (optional)')}
      {hint
        ? t('auto.web.accounts.LinkAccount.eeb88ec742', ' · {{value0}} accounts are listed first', {
            value0: hint
          })
        : ''}
      <select
        id={`${id}-account`}
        className={fieldClass}
        value={value ?? ''}
        onChange={(e) =>
          e.target.value === ADD ? addAccount(pickKey) : onChange(e.target.value || null)
        }
      >
        <option value="">{t('auto.web.accounts.LinkAccount.323f3fa990', 'None')}</option>
        {sorted.map((a) => (
          <option key={a.id} value={a.id}>
            {`${a.name ?? 'No name'} · ${a.platformName} · ${a.signInEmail ?? 'no email'}`}
          </option>
        ))}
        <option value={ADD}>{t('auto.web.accounts.LinkAccount.fab0f7e77e', 'Add account…')}</option>
      </select>
      {accounts === null && (
        <span>{t('auto.web.accounts.LinkAccount.5307c91908', 'Loading the accounts…')}</span>
      )}
    </label>
  )
}
