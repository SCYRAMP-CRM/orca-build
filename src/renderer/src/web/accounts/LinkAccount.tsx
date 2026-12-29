import { useContext, useEffect, useRef } from 'react'
import { platformHintFor } from '../../../../shared/accounts-tabs/codebase-tabs'
import { LinkAccountsContext } from './link-account-context'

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
      Account (optional){hint ? ` · ${hint} accounts are listed first` : ''}
      <select
        id={`${id}-account`}
        className={fieldClass}
        value={value ?? ''}
        onChange={(e) =>
          e.target.value === ADD ? addAccount(pickKey) : onChange(e.target.value || null)
        }
      >
        <option value="">None</option>
        {sorted.map((a) => (
          <option key={a.id} value={a.id}>
            {`${a.name ?? 'No name'} · ${a.platformName} · ${a.signInEmail ?? 'no email'}`}
          </option>
        ))}
        <option value={ADD}>Add account…</option>
      </select>
      {accounts === null && <span>Loading the accounts…</span>}
    </label>
  )
}
