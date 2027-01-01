import type React from 'react'
import { useEffect, useState } from 'react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { runtimeTargetForOwnerEnvironment } from '@/runtime/rpc/targets/runtime-client-target'
import { useAppStore } from '@/store/index'
import type { RuntimeStatus } from '../../../../../shared/remote-runtime/session-graph/runtime-session-contracts'

type Recovery = RuntimeStatus['lastRecovery']

/** One line for each server its watchdog brought back: when, and from what. */
export function ServerLastRecoveryRow(): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const environments = useAppStore((s) => s.runtimeEnvironments)
  const [recoveries, setRecoveries] = useState<ReadonlyMap<string, Recovery>>(new Map())
  const environmentIds = environments.map((environment) => environment.id).join('\n')

  useEffect(() => {
    let cancelled = false
    for (const id of environmentIds ? environmentIds.split('\n') : []) {
      void callRuntimeRpc<RuntimeStatus>(runtimeTargetForOwnerEnvironment(id), 'status.get').then(
        (status) => {
          if (!cancelled) {
            setRecoveries((known) => new Map(known).set(id, status.lastRecovery))
          }
        },
        // A server that cannot be asked has no line to show.
        () => {}
      )
    }
    return () => {
      cancelled = true
    }
  }, [environmentIds])

  const lines = environments.flatMap((environment) => {
    const recovery = recoveries.get(environment.id)
    return recovery ? [{ environment, recovery }] : []
  })
  if (lines.length === 0) {
    return null
  }
  return (
    <>
      {lines.map(({ environment, recovery }) => (
        <p key={environment.id} className="px-5 py-3 text-xs text-muted-foreground">
          {environments.length > 1 ? `${environment.name}: ` : null}
          {t(
            'settings.general.watchdog.lastRecovery',
            'Orca last recovered on {{when}} ({{cause}}).',
            {
              when: new Date(recovery.at).toLocaleString(locale),
              cause: recovery.cause
            }
          )}
        </p>
      ))}
    </>
  )
}
