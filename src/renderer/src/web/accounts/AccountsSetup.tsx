import { runWithFinally } from '@/lib/run-with-finally'
import { useState, type ReactNode } from 'react'
import { DatabaseIcon, KeyRoundIcon, UnplugIcon } from 'lucide-react'
import type {
  ConnectionProblem,
  KeyBackupAnswer
} from '../../../../shared/accounts-page/accounts-connection-types'
import { accountsFetch } from './api'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Notice } from './ui/notice'
import { toast } from './ui/sonner'
import { useTranslate } from '@/i18n/use-translate'

// The first-use screens: connecting the records database (the one the owner's records application already uses; this page makes no table, no key and no login), the key that opens its sealed
// values, and the one-sentence reason to keep a backup of that key. They are drawn with the page's own parts (Notice, Button, Input, the same field classes as its modals).

const fieldClass =
  'h-9 min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring pointer-coarse:h-11'
const areaClass =
  'min-h-20 min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 py-2 font-mono text-code-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring'
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export const PROBLEM_TITLES: Record<ConnectionProblem, string> = {
  login_refused: 'Your records database refused the login',
  unreachable: "Can't reach your records database",
  certificate: 'The certificate of your records database was not accepted',
  unavailable: "Can't use your records database right now"
}

async function post<T>(path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await accountsFetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {})
    })
  } catch {
    throw new Error("The main PC can't be reached right now.")
  }
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const said =
      typeof data === 'object' && data !== null
        ? ((data as { message?: unknown; error?: unknown }).message ??
          (data as { error?: unknown }).error)
        : null
    throw new Error(typeof said === 'string' && said ? said : `The app answered ${res.status}.`)
  }
  return data as T
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="mx-auto mt-4 flex max-w-[640px] flex-col gap-4 rounded-lg border border-hairline bg-surface-card p-4 sm:p-6"
    >
      <h3 className="text-title-sm text-ink">{title}</h3>
      {children}
    </section>
  )
}

/** The connection form: sent once, never shown again. Only the answer's state comes back. */
export function ConnectionForm({ onConnected }: { onConnected: () => void }) {
  const t = useTranslate()
  const [f, setF] = useState({
    host: '',
    port: '5432',
    database: '',
    user: '',
    password: '',
    keyText: '',
    caPem: '',
    personId: ''
  })
  const [working, setWorking] = useState<'test' | 'save' | null>(null)
  const [tested, setTested] = useState<string | null>(null)
  const set = (patch: Partial<typeof f>) => {
    setF((o) => ({ ...o, ...patch }))
    setTested(null)
  }
  const body = () => ({
    host: f.host.trim(),
    port: Number(f.port),
    database: f.database.trim(),
    user: f.user.trim(),
    password: f.password,
    ...(f.keyText.trim() ? { keyText: f.keyText.trim() } : {}),
    ...(f.caPem.trim() ? { caPem: f.caPem.trim() } : {}),
    ...(f.personId.trim() ? { personId: f.personId.trim() } : {})
  })
  const run = async (kind: 'test' | 'save') => {
    setWorking(kind)
    return runWithFinally(
      async () => {
        try {
          if (kind === 'test') {
            const a = await post<{ ok: true } | { ok: false; problem: ConnectionProblem }>(
              '/connection/test',
              body()
            )
            setTested(a.ok ? 'It works: the database answered.' : PROBLEM_TITLES[a.problem])
          } else {
            const a = await post<{ state: string }>('/connection', body())
            // Saved (or refused with a state to show): the form forgets everything that was typed.
            setF({
              host: '',
              port: '5432',
              database: '',
              user: '',
              password: '',
              keyText: '',
              caPem: '',
              personId: ''
            })
            if (a.state !== 'ready')
              toast.message(
                t(
                  'auto.web.accounts.AccountsSetup.4484dd7652',
                  'Saved nothing: see the message above.'
                )
              )
            onConnected()
          }
        } catch (e) {
          toast.error(message(e))
        }
      },
      () => {
        setWorking(null)
      }
    )
  }
  const ok = f.host.trim() && Number(f.port) > 0 && f.database.trim() && f.user.trim() && f.password
  return (
    <Card title={t('auto.web.accounts.AccountsSetup.68f2c10bc8', 'Connect your records database')}>
      <p className="text-body-sm text-body">
        {t(
          'auto.web.accounts.AccountsSetup.55961fcf94',
          'The records are kept in a database you own. What you type here is sent once, kept sealed on this computer, and never shown again.'
        )}
      </p>
      <form
        className="flex flex-col gap-4"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          if (!working && ok) void run('save')
        }}
      >
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.AccountsSetup.8f83df958d', 'Server name')}
            <Input
              className={fieldClass}
              value={f.host}
              onChange={(e) => set({ host: e.target.value })}
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.AccountsSetup.7a092d3062', 'Port')}
            <Input
              className={fieldClass}
              inputMode="numeric"
              value={f.port}
              onChange={(e) => set({ port: e.target.value })}
            />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.AccountsSetup.36242afca3', 'Database')}
            <Input
              className={fieldClass}
              value={f.database}
              onChange={(e) => set({ database: e.target.value })}
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.AccountsSetup.a708e60995', 'User')}
            <Input
              className={fieldClass}
              value={f.user}
              onChange={(e) => set({ user: e.target.value })}
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-caption text-body">
          {t('auto.web.accounts.AccountsSetup.8eddf9b132', 'Password')}
          <Input
            className={fieldClass}
            type="password"
            autoComplete="new-password"
            value={f.password}
            onChange={(e) => set({ password: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-caption text-body">
          {t(
            'auto.web.accounts.AccountsSetup.711fd99f57',
            'Key file text (the line inside accounts-db.key)'
          )}
          <Input
            className={fieldClass}
            type="password"
            autoComplete="off"
            value={f.keyText}
            onChange={(e) => set({ keyText: e.target.value })}
          />
        </label>
        <p className="-mt-2 text-caption text-body">
          {t(
            'auto.web.accounts.AccountsSetup.9abf21ed58',
            'The key is checked against a sealed value that is already in the database. When there is none yet, it cannot be checked and is taken as you give it: make sure it is the right one.'
          )}
        </p>
        <label className="flex flex-col gap-1 text-caption text-body">
          {t('auto.web.accounts.AccountsSetup.155391cac4', 'Certificate file text (optional)')}
          <textarea
            className={areaClass}
            value={f.caPem}
            onChange={(e) => set({ caPem: e.target.value })}
            spellCheck={false}
          />
        </label>
        <label className="flex flex-col gap-1 text-caption text-body">
          {t(
            'auto.web.accounts.AccountsSetup.aefbf22bb0',
            'Person id (optional, only when the records belong to another CRM account)'
          )}
          <Input
            className={fieldClass}
            value={f.personId}
            onChange={(e) => set({ personId: e.target.value })}
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        {tested && (
          <p role="status" className="text-body-sm text-body-strong">
            {tested}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={!ok || working !== null}
            onClick={() => void run('test')}
          >
            {working === 'test'
              ? t('auto.web.accounts.AccountsSetup.7989df84df', 'Testing…')
              : t('auto.web.accounts.AccountsSetup.e353d4ae6c', 'Test')}
          </Button>
          <Button type="submit" disabled={!ok || working !== null}>
            {working === 'save'
              ? t('auto.web.accounts.AccountsSetup.122a730404', 'Connecting…')
              : t('auto.web.accounts.AccountsSetup.9c53b6bced', 'Connect')}
          </Button>
        </div>
      </form>
    </Card>
  )
}

/** The key that opens the sealed values: its text, or a backup file with its passphrase. */
export function KeyForm({ onLoaded }: { onLoaded: () => void }) {
  const t = useTranslate()
  const [keyText, setKeyText] = useState('')
  const [backup, setBackup] = useState('')
  const [pass, setPass] = useState('')
  const [working, setWorking] = useState(false)
  const load = async (body: unknown) => {
    setWorking(true)
    return runWithFinally(
      async () => {
        try {
          await post('/key/load', body)
          setKeyText('')
          setBackup('')
          setPass('')
          onLoaded()
        } catch (e) {
          toast.error(message(e))
        }
      },
      () => {
        setWorking(false)
      }
    )
  }
  return (
    <Card title={t('auto.web.accounts.AccountsSetup.5a7e868b84', 'Give this computer the key')}>
      <form
        className="flex flex-col gap-4"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          if (!working && keyText.trim()) void load({ keyText: keyText.trim() })
        }}
      >
        <label className="flex flex-col gap-1 text-caption text-body">
          {t(
            'auto.web.accounts.AccountsSetup.711fd99f57',
            'Key file text (the line inside accounts-db.key)'
          )}
          <Input
            className={fieldClass}
            type="password"
            autoComplete="off"
            value={keyText}
            onChange={(e) => setKeyText(e.target.value)}
          />
        </label>
        <div>
          <Button type="submit" disabled={working || !keyText.trim()}>
            {t('auto.web.accounts.AccountsSetup.c42aea10bf', 'Use this key')}
          </Button>
        </div>
      </form>
      <form
        className="flex flex-col gap-4 border-t border-hairline pt-4"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          if (!working && backup.trim() && pass)
            void load({ backupFile: backup.trim(), passphrase: pass })
        }}
      >
        <p className="text-body-sm text-body">
          {t(
            'auto.web.accounts.AccountsSetup.84be0f9e87',
            'Or restore it from a backup you saved earlier.'
          )}
        </p>
        <label className="flex flex-col gap-1 text-caption text-body">
          {t('auto.web.accounts.AccountsSetup.d247045c2c', 'Backup file text')}
          <textarea
            className={areaClass}
            value={backup}
            onChange={(e) => setBackup(e.target.value)}
            spellCheck={false}
          />
        </label>
        <label className="flex flex-col gap-1 text-caption text-body">
          {t('auto.web.accounts.AccountsSetup.21b2cabe22', 'Passphrase')}
          <Input
            className={fieldClass}
            type="password"
            autoComplete="off"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
          />
        </label>
        <div>
          <Button type="submit" variant="secondary" disabled={working || !backup.trim() || !pass}>
            {t('auto.web.accounts.AccountsSetup.0be624c6b6', 'Restore the key')}
          </Button>
        </div>
      </form>
    </Card>
  )
}

/** "Save a backup of the key": a passphrase of 12 or more characters seals the key into a file that is downloaded. */
export function KeyBackup() {
  const t = useTranslate()
  const [pass, setPass] = useState('')
  const [again, setAgain] = useState('')
  const [working, setWorking] = useState(false)
  const [saved, setSaved] = useState(false)
  const bad =
    pass.length > 0 && pass.length < 12
      ? 'At least 12 characters.'
      : pass !== again && again
        ? 'The two are not the same.'
        : null
  const save = async () => {
    setWorking(true)
    return runWithFinally(
      async () => {
        try {
          const a = await post<KeyBackupAnswer>('/key/backup', { passphrase: pass })
          const url = URL.createObjectURL(new Blob([a.file], { type: 'text/plain' }))
          const link = document.createElement('a')
          link.href = url
          link.download = a.fileName
          document.body.append(link)
          link.click()
          link.remove()
          setTimeout(() => URL.revokeObjectURL(url), 1000)
          setPass('')
          setAgain('')
          setSaved(true)
        } catch (e) {
          toast.error(message(e))
        }
      },
      () => {
        setWorking(false)
      }
    )
  }
  return (
    <Card title={t('auto.web.accounts.AccountsSetup.9c597a619d', 'Save a backup of the key')}>
      <p className="text-body-sm text-body">
        {t(
          'auto.web.accounts.AccountsSetup.fe9aac550a',
          'Without this key the saved values can never be opened again, for example on a new computer, so keep the file and its passphrase somewhere other than this computer.'
        )}
      </p>
      <form
        className="flex flex-col gap-4"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          if (!working && pass.length >= 12 && pass === again) void save()
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.AccountsSetup.21b2cabe22', 'Passphrase')}
            <Input
              className={fieldClass}
              type="password"
              autoComplete="new-password"
              value={pass}
              onChange={(e) => {
                setPass(e.target.value)
                setSaved(false)
              }}
            />
          </label>
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.AccountsSetup.44f77eeb83', 'Passphrase again')}
            <Input
              className={fieldClass}
              type="password"
              autoComplete="new-password"
              value={again}
              onChange={(e) => setAgain(e.target.value)}
            />
          </label>
        </div>
        {bad && (
          <p role="alert" className="text-caption text-error">
            {bad}
          </p>
        )}
        {saved && (
          <p role="status" className="text-body-sm text-body-strong">
            {t(
              'auto.web.accounts.AccountsSetup.55272baf96',
              'The file was saved. Keep it with its passphrase.'
            )}
          </p>
        )}
        <div>
          <Button type="submit" disabled={working || pass.length < 12 || pass !== again}>
            {t('auto.web.accounts.AccountsSetup.9c597a619d', 'Save a backup of the key')}
          </Button>
        </div>
      </form>
    </Card>
  )
}

/** The screen for each state that is not ready. */
export function AccountsSetup({
  status,
  reload
}: {
  status:
    | { state: 'no-connection' }
    | { state: 'connection-problem'; problem: ConnectionProblem }
    | { state: 'tables-missing' }
    | { state: 'key-missing' }
    | { state: 'key-mismatch' }
  reload: () => void
}) {
  const t = useTranslate()
  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-16 sm:px-6 sm:pt-8 lg:px-8">
      <div className="max-w-[720px]">
        <h1 className="text-display-md text-ink">
          {t('auto.web.accounts.AccountsSetup.2ca0daf9a6', 'Accounts')}
        </h1>
      </div>
      <div className="mt-4 max-w-[1200px]">
        {status.state === 'no-connection' && (
          <>
            <Notice
              icon={DatabaseIcon}
              title={t(
                'auto.web.accounts.AccountsSetup.d553442e0b',
                'Not connected to your records database yet'
              )}
              detail="Connect the database the records are kept in. Nothing is made or changed in it."
              className="pb-0"
            />
            <ConnectionForm onConnected={reload} />
          </>
        )}
        {status.state === 'connection-problem' && (
          <>
            <Notice
              icon={UnplugIcon}
              tone="error"
              title={PROBLEM_TITLES[status.problem]}
              detail="Check what you typed and try again."
              className="pb-0"
            >
              <Button variant="secondary" onClick={reload}>
                {t('auto.web.accounts.AccountsSetup.f582953eb5', 'Check again')}
              </Button>
            </Notice>
            <ConnectionForm onConnected={reload} />
          </>
        )}
        {status.state === 'tables-missing' && (
          <Notice
            icon={DatabaseIcon}
            title={t(
              'auto.web.accounts.AccountsSetup.0c670a55b6',
              'The records tables are not in your database yet'
            )}
            detail="Connected, but the tables of the records are not there (or the login may not read them). Nothing is changed by this page."
          >
            <Button variant="secondary" onClick={reload}>
              {t('auto.web.accounts.AccountsSetup.f582953eb5', 'Check again')}
            </Button>
          </Notice>
        )}
        {status.state === 'key-missing' && (
          <>
            <Notice
              icon={KeyRoundIcon}
              title={t(
                'auto.web.accounts.AccountsSetup.b3302bd9fa',
                'This computer has no key for your records database'
              )}
              detail="The values are sealed in the database and this computer has no key file yet."
              className="pb-0"
            />
            <KeyForm onLoaded={reload} />
          </>
        )}
        {status.state === 'key-mismatch' && (
          <>
            <Notice
              icon={KeyRoundIcon}
              tone="error"
              title={t(
                'auto.web.accounts.AccountsSetup.f7abbef2a1',
                'The key here does not open your records database'
              )}
              detail="Nothing was saved and nothing is shown. Give the right key, or restore it from a backup."
              className="pb-0"
            />
            <KeyForm onLoaded={reload} />
          </>
        )}
      </div>
    </div>
  )
}
