import { useCallback, useEffect, useState } from 'react'
import { LaptopIcon, Loader2Icon, MonitorSmartphoneIcon, RefreshCwIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { callRuntimeResult } from '../runtime/client/web-runtime-calls'

type OnlineDevice = { name: string; os: string; isOrcaHost: boolean }
type DevicesState =
  | { kind: 'loading' }
  | { kind: 'ready'; devices: OnlineDevice[] }
  | { kind: 'error' }

function osLabel(os: string): string {
  const names: Record<string, string> = {
    windows: 'Windows',
    linux: 'Linux',
    macos: 'macOS',
    ios: 'iOS',
    android: 'Android'
  }
  return names[os.toLowerCase()] ?? os
}

export function WebDevices(): React.JSX.Element {
  const t = useTranslate()
  const [state, setState] = useState<DevicesState>({ kind: 'loading' })
  const [revision, setRevision] = useState(0)
  const [refreshing, setRefreshing] = useState(false)

  const refresh = useCallback(() => {
    setRefreshing(true)
    setRevision((current) => current + 1)
  }, [])

  useEffect(() => {
    let active = true
    void callRuntimeResult<OnlineDevice[]>('host.tailscale.onlineDevices', undefined, 12_000)
      .then((devices) => {
        if (active) {
          setState({ kind: 'ready', devices })
        }
      })
      .catch(() => {
        if (active) {
          setState({ kind: 'error' })
        }
      })
      .finally(() => {
        if (active) {
          setRefreshing(false)
        }
      })
    return () => {
      active = false
    }
  }, [revision])

  const devices = state.kind === 'ready' ? state.devices : []

  return (
    <div className="min-h-full bg-background px-4 py-6 text-foreground sm:px-8 sm:py-8">
      <div className="mx-auto w-full max-w-3xl">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2 text-muted-foreground">
              <MonitorSmartphoneIcon aria-hidden className="size-4" />
              <span className="text-2xs font-semibold uppercase tracking-wider">
                {t('web.routes.network', 'Tailscale network')}
              </span>
            </div>
            <h1 className="text-xl font-semibold leading-7">
              {t('web.routes.devices', 'Devices')}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {state.kind === 'ready'
                ? t('web.routes.onlineCount', '{{count}} online', { count: devices.length })
                : t('web.routes.onlineDescription', 'Online devices visible to this Orca host')}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={refresh}
            disabled={state.kind === 'loading' || refreshing}
          >
            {refreshing ? (
              <Loader2Icon aria-hidden className="size-4 animate-spin" />
            ) : (
              <RefreshCwIcon aria-hidden className="size-4" />
            )}
            {t('web.routes.refresh', 'Refresh')}
          </Button>
        </header>

        {state.kind === 'loading' ? (
          <div
            role="status"
            className="flex items-center gap-2 py-10 text-sm text-muted-foreground"
          >
            <Loader2Icon aria-hidden className="size-4 animate-spin" />
            {t('web.routes.loadingDevices', 'Loading devices…')}
          </div>
        ) : state.kind === 'error' ? (
          <div role="alert" className="py-10">
            <p className="text-sm font-medium">
              {t('web.routes.devicesError', 'Could not load Tailscale devices.')}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {t(
                'web.routes.devicesErrorHint',
                'Check that Orca is connected and Tailscale is running on its host.'
              )}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={refresh}
              disabled={refreshing}
            >
              {t('web.routes.tryAgain', 'Try again')}
            </Button>
          </div>
        ) : devices.length === 0 ? (
          <div className="py-10 text-sm text-muted-foreground">
            {t('web.routes.noOnlineDevices', 'No online devices are visible to this Orca host.')}
          </div>
        ) : (
          <ul
            aria-label={t('web.routes.onlineDevices', 'Online devices')}
            className="divide-y divide-border"
          >
            {devices.map((device) => (
              <li
                key={`${device.isOrcaHost ? 'host' : 'peer'}-${device.name}`}
                className="flex min-w-0 items-center gap-3 py-4"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-md border border-border bg-muted text-muted-foreground">
                  <LaptopIcon aria-hidden className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{device.name}</span>
                  <span className="block text-xs text-muted-foreground">{osLabel(device.os)}</span>
                </span>
                {device.isOrcaHost ? (
                  <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-2xs font-medium text-muted-foreground">
                    {t('web.routes.orcaHost', 'Orca host')}
                  </span>
                ) : null}
                <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <span aria-hidden className="size-1.5 rounded-full bg-foreground" />
                  {t('web.routes.online', 'Online')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
