import { runWithFinally } from '@/lib/run-with-finally'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type {
  AccountsDatabasesAnswer,
  AccountsPing
} from '../../../../shared/accounts-page/accounts-page-types'
import { accountsProblemWords } from './AccountsList'
import { pingAccountsDatabase, readAccountsDatabases } from './accounts-page-client'

export function AccountsDatabases(): React.JSX.Element {
  const t = useTranslate()
  const [answer, setAnswer] = useState<AccountsDatabasesAnswer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    readAccountsDatabases()
      .then((value) => current && setAnswer(value))
      .catch((reason: unknown) => {
        if (current) {
          setError(reason instanceof Error ? reason.message : String(reason))
        }
      })
    return () => {
      current = false
    }
  }, [])

  const ping = async (key: string): Promise<void> => {
    setBusy(key)
    setError(null)
    return runWithFinally(
      async () => {
        try {
          const result = await pingAccountsDatabase(key)
          setAnswer((value) =>
            value
              ? { ...value, pings: [...value.pings.filter((old) => old.key !== key), result] }
              : value
          )
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : String(reason))
        }
      },
      () => {
        setBusy(null)
      }
    )
  }

  const words = (last: AccountsPing): string =>
    [
      last.up ? t('accountsPage.up', 'Up') : t('accountsPage.down', 'Down'),
      last.latencyMs === null ? null : `${last.latencyMs} ms`,
      last.problem ? accountsProblemWords(last.problem, t) : null,
      t('accountsPage.lastPing', 'last ping {{time}}', {
        time: new Date(last.at).toLocaleTimeString()
      })
    ]
      .filter(Boolean)
      .join(' · ')

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {!answer && !error ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t('accountsPage.loading', 'Loading…')}
        </p>
      ) : null}
      {answer?.databases.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('accountsPage.noDatabases', 'No database is set up on this computer.')}
        </p>
      ) : null}
      {answer?.databases.map((database) => {
        const last = answer.pings.find((value) => value.key === database.key)
        return (
          <section
            key={database.key}
            aria-label={database.label}
            className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">{database.label}</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy !== null}
                onClick={() => void ping(database.key)}
              >
                {busy === database.key
                  ? t('accountsPage.pinging', 'Pinging…')
                  : t('accountsPage.ping', 'Ping')}
              </Button>
            </div>
            <p className="font-mono text-xs break-all text-muted-foreground">{database.address}</p>
            <p className="text-xs text-muted-foreground">
              {database.check === 'login'
                ? t(
                    'accountsPage.checkLogin',
                    'Ping signs in and runs a test query. No records are read.'
                  )
                : t(
                    'accountsPage.checkReach',
                    'Ping only checks that it answers. Orca has no login to it.'
                  )}
            </p>
            <p role="status" className="text-sm">
              {last ? words(last) : t('accountsPage.notPinged', 'Not pinged yet.')}
            </p>
          </section>
        )
      })}
    </div>
  )
}
