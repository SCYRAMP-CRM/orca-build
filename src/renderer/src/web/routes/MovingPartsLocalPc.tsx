import { ArrowDownIcon, MessageSquareIcon, RefreshCwIcon, UserRoundIcon } from 'lucide-react'
import { OrcaLogoSettingsIcon } from '@/components/settings/page/orca-logo-settings-icon'
import { ClaudeIcon, OpenAIIcon } from '@/components/status-bar/accounts/provider-icons'
import { useTranslate } from '@/i18n/use-translate'

function ProviderLane({
  icon,
  client,
  clientRole,
  subscription,
  signIn
}: {
  icon: React.ReactNode
  client: string
  clientRole: string
  subscription: string
  signIn: string
}): React.JSX.Element {
  return (
    <div className="row-span-4 grid min-w-0 grid-rows-subgrid px-1.5 sm:px-3">
      <div aria-hidden className="mx-auto h-3 border-l border-muted-foreground/60 sm:h-4" />
      <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-2 py-2.5 text-left text-card-foreground shadow-xs sm:gap-3 sm:py-4">
        <span aria-hidden>{icon}</span>
        <div>
          <h3 className="text-sm font-semibold">{client}</h3>
          <p className="text-xs text-muted-foreground">{clientRole}</p>
        </div>
      </div>
      <ArrowDownIcon aria-hidden className="mx-auto my-1 size-4 text-muted-foreground" />
      <div className="flex flex-col items-center justify-center gap-1 rounded-xl border border-border bg-muted px-2 py-2.5 sm:py-4">
        <UserRoundIcon aria-hidden className="size-4 text-muted-foreground" />
        <p className="text-xs leading-tight font-medium sm:text-sm">{subscription}</p>
        <p className="text-xs leading-tight text-muted-foreground">{signIn}</p>
      </div>
    </div>
  )
}

export function MovingPartsLocalDiagram({
  children
}: {
  children?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const clientRole = t('web.movingParts.client', 'Client')
  const signIn = t('web.movingParts.manualSignIn', 'Manual email sign-in')
  return (
    <section
      data-diagram-node="local-pc"
      aria-label={t('web.movingParts.localPcDiagram', 'Local PC diagram')}
      className="rounded-xl border border-border bg-card text-card-foreground"
    >
      <h3 className="border-b border-border px-3 py-2 text-left text-sm font-semibold sm:px-6">
        {t('web.movingParts.localPc', 'Local PC')}
      </h3>
      <div className="mx-auto max-w-lg px-2 py-3 text-center sm:px-6 sm:py-6">
        <div className="mx-auto max-w-xs rounded-xl border border-border bg-muted">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5 sm:px-4 sm:py-3">
            <p className="flex items-center gap-2 text-base font-semibold">
              <OrcaLogoSettingsIcon className="size-6 shrink-0" />
              {t('web.movingParts.orcaApp', 'Orca app')}
            </p>
            <ul className="flex divide-x divide-border text-sm font-medium">
              <li className="pr-2 sm:pr-3">{t('web.movingParts.dev', 'Dev')}</li>
              <li className="pl-2 sm:pl-3">{t('web.movingParts.build', 'Build')}</li>
            </ul>
          </div>
          <div className="flex items-center gap-2.5 border-t border-border px-3 py-2.5 text-left sm:px-4 sm:py-3">
            <RefreshCwIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <div>
              <p className="text-xs font-medium">
                {t('web.movingParts.updateButton', 'Update button')}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('web.movingParts.updateEffect', 'Updates the installed Orca app')}
              </p>
            </div>
          </div>
        </div>
        <div className="relative">
          {children && (
            <div
              aria-hidden
              className="absolute top-2 bottom-6 left-0 w-1/2 border-t border-l border-muted-foreground/60"
            />
          )}
          <div aria-hidden className="mx-auto h-3 w-0 border-l border-muted-foreground/60 sm:h-4" />
          <p className="flex items-center justify-center gap-2 text-sm font-medium">
            <MessageSquareIcon aria-hidden className="size-4 text-muted-foreground" />
            {t('web.movingParts.localChats', 'Local chat sessions')}
          </p>
          <div
            aria-hidden
            className="mx-auto h-3 w-1/2 border-b border-muted-foreground/60 before:mx-auto before:block before:h-full before:w-0 before:border-l before:border-muted-foreground/60 sm:h-4"
          />
          <div className="grid grid-cols-2">
            <ProviderLane
              icon={<OpenAIIcon size={20} />}
              client={t('web.movingParts.codex', 'Codex')}
              clientRole={clientRole}
              subscription={t('web.movingParts.codexSubscription', 'Codex subscription')}
              signIn={signIn}
            />
            <ProviderLane
              icon={<ClaudeIcon size={20} />}
              client={t('web.movingParts.claude', 'Claude')}
              clientRole={clientRole}
              subscription={t('web.movingParts.claudeSubscription', 'Claude subscription')}
              signIn={signIn}
            />
          </div>
          {children}
        </div>
      </div>
    </section>
  )
}
