import { useCallback, useEffect, useMemo, useState } from 'react'
import { LaptopIcon, MessageSquareIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { runWithFinally } from '@/lib/run-with-finally'
import { useTranslate } from '@/i18n/use-translate'
import {
  cleanDeviceName,
  createDevicesClient,
  DevicesError,
  type CrmDevice,
  type DevicesByUser,
  type DevicesClient
} from './web-devices-client'

type View =
  | { kind: 'loading' }
  | { kind: 'error'; reason: 'unavailable' | 'signed-out' | 'failed' }
  | { kind: 'ready'; data: DevicesByUser }

const PLATFORM_NAMES: Record<string, string> = {
  win32: 'Windows',
  darwin: 'macOS',
  linux: 'Linux',
  android: 'Android',
  ios: 'iOS'
}

function platformName(platform: string | null): string | null {
  return platform ? (PLATFORM_NAMES[platform.toLowerCase()] ?? platform) : null
}

function addedOn(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

/**
 * CRM → User-wise devices: each person's devices, grouped by person. An organisation admin sees everybody;
 * everyone else sees only their own (the CRM decides which). It reads once when it opens and once after a
 * rename or removal. There is no timer, and nothing here says whether a device is online.
 */
export function WebCrmDevices({ client: injected }: { client?: DevicesClient }): React.JSX.Element {
  const t = useTranslate()
  const [client] = useState<DevicesClient>(() => injected ?? createDevicesClient())
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [editing, setEditing] = useState<{ device: CrmDevice; name: string } | null>(null)
  const [removing, setRemoving] = useState<CrmDevice | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(false)

  const load = useCallback(async (): Promise<void> => {
    try {
      setView({ kind: 'ready', data: await client.listByUser() })
    } catch (error) {
      setView({
        kind: 'error',
        reason: error instanceof DevicesError ? error.kind : 'failed'
      })
    }
  }, [client])

  useEffect(() => {
    void load()
  }, [load])

  const total = useMemo(
    () => (view.kind === 'ready' ? view.data.users.reduce((n, u) => n + u.devices.length, 0) : 0),
    [view]
  )

  const change = async (run: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    setProblem(false)
    await runWithFinally(
      async () => {
        try {
          await run()
          setEditing(null)
          setRemoving(null)
        } catch {
          setProblem(true)
        }
      },
      () => setBusy(false)
    )
    // Showing what the CRM now holds also covers a device that someone else already removed.
    await load()
  }

  if (view.kind === 'loading') {
    return (
      <p className="text-sm text-muted-foreground">
        {t('web.devices.page.loading', 'Loading devices…')}
      </p>
    )
  }
  if (view.kind === 'error') {
    return (
      <div role="alert" className="space-y-2 rounded-xl border border-border bg-card p-4 text-sm">
        <p className="font-medium text-card-foreground">
          {view.reason === 'unavailable'
            ? t('web.devices.page.notOn', 'User-wise devices are not switched on yet.')
            : view.reason === 'signed-out'
              ? t('web.devices.page.signedOut', 'Your CRM sign-in has ended. Sign in again.')
              : t('web.devices.page.failed', 'Could not load the devices.')}
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setView({ kind: 'loading' })
            void load()
          }}
        >
          {t('web.devices.page.tryAgain', 'Try again')}
        </Button>
      </div>
    )
  }

  const { data } = view
  return (
    <div className="space-y-4">
      {problem ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {t(
            'web.devices.page.changeFailed',
            'That change did not go through. The list shows what the CRM holds now.'
          )}
        </p>
      ) : null}
      {total === 0 ? (
        <div className="space-y-1 rounded-xl border border-border bg-card p-4 text-sm">
          <p className="font-medium text-card-foreground">
            {data.scope === 'all'
              ? t('web.devices.page.noneAll', 'Nobody has added a device yet.')
              : t('web.devices.page.noneOwn', 'You have not added a device yet.')}
          </p>
          <p className="text-muted-foreground">
            {t(
              'web.devices.page.noneHint',
              'Open Orca web on a computer and press “Add this device”. A computer that sends its chat names is added by itself.'
            )}
          </p>
        </div>
      ) : (
        data.users.map((user) => (
          <section
            key={user.userId}
            data-device-group=""
            className="overflow-hidden rounded-xl border border-border bg-card"
          >
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-3">
              <h3 className="font-medium text-card-foreground">{user.name}</h3>
              {user.devices.some((d) => d.mine) ? (
                <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
                  {t('web.devices.page.you', 'You')}
                </span>
              ) : null}
              {data.scope === 'all' && user.email ? (
                <span className="text-xs text-muted-foreground">{user.email}</span>
              ) : null}
              <span className="ml-auto text-xs text-muted-foreground">
                {user.devices.length === 1
                  ? t('web.devices.page.oneDevice', '1 device')
                  : t('web.devices.page.manyDevices', '{{count}} devices', {
                      count: user.devices.length
                    })}
              </span>
            </header>
            <ul className="divide-y divide-border">
              {user.devices.map((device) => {
                const canChange = device.mine || data.scope === 'all'
                const platform = platformName(device.platform)
                const date = addedOn(device.addedAt)
                return (
                  <li key={device.id} data-device-row="" className="space-y-2 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <LaptopIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1 basis-48">
                        <p
                          className="truncate font-medium text-card-foreground"
                          title={device.name}
                        >
                          {device.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {[
                            platform,
                            date ? t('web.devices.page.added', 'Added {{date}}', { date }) : null
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      {device.chatCount !== null ? (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <MessageSquareIcon aria-hidden className="size-3.5" />
                          {device.chatCount === 1
                            ? t('web.devices.page.oneChat', '1 chat')
                            : t('web.devices.page.manyChats', '{{count}} chats', {
                                count: device.chatCount
                              })}
                        </span>
                      ) : null}
                      {canChange ? (
                        <div className="flex gap-1">
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            disabled={busy}
                            aria-label={t('web.devices.page.rename', 'Rename {{name}}', {
                              name: device.name
                            })}
                            onClick={() => {
                              setRemoving(null)
                              setEditing({ device, name: device.name })
                            }}
                          >
                            <PencilIcon aria-hidden />
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            disabled={busy}
                            aria-label={t('web.devices.page.remove', 'Remove {{name}}', {
                              name: device.name
                            })}
                            onClick={() => {
                              setEditing(null)
                              setRemoving(device)
                            }}
                          >
                            <Trash2Icon aria-hidden />
                          </Button>
                        </div>
                      ) : null}
                    </div>
                    {editing?.device.id === device.id ? (
                      <form
                        className="flex flex-wrap items-center gap-2"
                        onSubmit={(event) => {
                          event.preventDefault()
                          void change(() => client.rename(device.id, editing.name))
                        }}
                      >
                        <Input
                          value={editing.name}
                          maxLength={200}
                          autoFocus
                          aria-label={t('web.devices.nameLabel', 'Device name')}
                          className="min-w-0 flex-1 basis-48"
                          onChange={(event) => setEditing({ device, name: event.target.value })}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditing(null)}
                        >
                          {t('web.devices.page.cancel', 'Cancel')}
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={busy || !cleanDeviceName(editing.name)}
                        >
                          {t('web.devices.page.save', 'Save')}
                        </Button>
                      </form>
                    ) : null}
                    {removing?.id === device.id ? (
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <p className="min-w-0 flex-1 basis-64 text-muted-foreground">
                          {t(
                            'web.devices.page.removeAsk',
                            'Remove “{{name}}” from the list? Its chat names are kept. It comes back only when someone presses “Add this device” on that computer.',
                            { name: device.name }
                          )}
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setRemoving(null)}
                        >
                          {t('web.devices.page.cancel', 'Cancel')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={busy}
                          onClick={() => void change(() => client.remove(device.id))}
                        >
                          {t('web.devices.page.removeConfirm', 'Remove')}
                        </Button>
                      </div>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}
