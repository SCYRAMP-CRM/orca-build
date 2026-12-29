import { useState } from 'react'
import { ArrowLeftIcon } from 'lucide-react'
import { accountsFetch } from './api'
import { KeyBackup } from './AccountsSetup'
import { CodebaseEnvSetting } from './CodebaseEnvSetting'
import { CodebaseListSetting } from './CodebaseListSetting'
import { CodebaseTabsSetting } from './CodebaseTabsSetting'
import { CodebaseWindowSetting } from './CodebaseWindowSetting'
import { Button } from './ui/button'
import { ConfirmDialog } from './ui/confirm-dialog'
import { toast } from './ui/sonner'
import { Link } from './nav'

// The original keeps these four switches in its Settings page (Settings > Pages); Orca's web client has no settings page, so they sit here, at ?settings=pages, with the connection and the key's backup.
// Kept on this device only.

export function AccountsSettings({ onForgotten }: { onForgotten: () => void }) {
  const [forgetting, setForgetting] = useState(false)
  const [pinging, setPinging] = useState(false)
  const ping = async () => {
    setPinging(true)
    try {
      const res = await accountsFetch('/connection/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      })
      const body = (await res.json().catch(() => null)) as { ok?: boolean; ms?: number } | null
      if (res.ok && body?.ok)
        toast.success(`Up${typeof body.ms === 'number' ? ` (${body.ms} ms).` : '.'}`)
      else toast.error('Your records database did not answer.')
    } catch {
      toast.error("The main PC can't be reached right now.")
    } finally {
      setPinging(false)
    }
  }
  const forget = async () => {
    const res = await accountsFetch('/connection/forget', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    })
    if (!res.ok) throw new Error(`The app answered ${res.status}.`)
    onForgotten()
  }
  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-16 sm:px-6 sm:pt-8 lg:px-8">
      <div className="max-w-[720px]">
        <Button asChild variant="ghost" size="sm" className="-ml-3">
          <Link to="?">
            <ArrowLeftIcon aria-hidden />
            Accounts
          </Link>
        </Button>
        <h1 className="mt-2 text-display-md text-ink">Page settings</h1>
      </div>
      <div className="mt-6 max-w-[720px]">
        <CodebaseListSetting />
        <CodebaseTabsSetting />
        <CodebaseEnvSetting />
        <CodebaseWindowSetting />
        <h2 className="mt-8 text-title-md text-ink">Your records database</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" disabled={pinging} onClick={() => void ping()}>
            {pinging ? 'Pinging…' : 'Ping'}
          </Button>
          <Button variant="secondary" onClick={() => setForgetting(true)}>
            Forget the connection
          </Button>
        </div>
        <KeyBackup />
      </div>
      <ConfirmDialog
        open={forgetting}
        onOpenChange={setForgetting}
        title="Forget the connection?"
        detail="The address and login saved on this computer are removed. The database itself is not touched."
        action="Forget"
        onConfirm={forget}
      />
    </div>
  )
}
