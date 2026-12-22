import {
  LaptopIcon,
  LayoutTemplateIcon,
  LogInIcon,
  MessageSquareIcon,
  ServerIcon
} from 'lucide-react'
import { OrcaLogoSettingsIcon } from '@/components/settings/page/orca-logo-settings-icon'
import { ClaudeIcon, OpenAIIcon } from '@/components/status-bar/accounts/provider-icons'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { MovingPartsPlannedDiagram } from './MovingPartsPlannedDiagram'
import { DiagramConnection, DiagramNodeHeader } from './MovingPartsDiagramParts'
import { MovingPartsLocalDiagram } from './MovingPartsLocalPc'
import { FIRST_AGENTIC_STEP } from './moving-parts-planned-steps'

const FIRST_PLANNED_STEP = 5
import { MovingPartsStorageDiagram } from './MovingPartsStorageDiagram'

const INTRODUCED_AT = {
  samCrm: 2,
  assignments: 3,
  storage: 3,
  buildTest: 4
} as const

const localBranch =
  'relative ml-4 mt-4 before:absolute before:top-5 before:-left-4 before:w-4 before:border-t before:border-muted-foreground/60 sm:ml-6 sm:before:-left-6 sm:before:w-6'

export function MovingPartsDiagram({ step }: { step: number }): React.JSX.Element {
  const t = useTranslate()
  const showCrm = step >= INTRODUCED_AT.samCrm
  const showAssignments = step >= INTRODUCED_AT.assignments
  const showStorage = step >= INTRODUCED_AT.storage
  const showBuildTest = step >= INTRODUCED_AT.buildTest
  return (
    <div
      data-moving-parts-diagram=""
      role="group"
      aria-label={
        step < FIRST_AGENTIC_STEP
          ? t('web.movingParts.modeDiagram', 'Christopher mode diagram')
          : t('web.movingParts.agenticDiagram', 'Agentic mode diagram')
      }
    >
      <MovingPartsLocalDiagram>
        {showCrm && (
          <>
            <div
              data-diagram-node="samcrm-frontend"
              className={cn(
                localBranch,
                'rounded-xl border border-border bg-card px-3 py-3 text-card-foreground',
                step === INTRODUCED_AT.samCrm && 'border-muted-foreground/60'
              )}
            >
              <DiagramNodeHeader
                icon={<LayoutTemplateIcon className="size-4" />}
                title={t('web.movingParts.samCrmFrontend', 'SamCRM frontend')}
                highlighted={step === INTRODUCED_AT.samCrm}
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                <p className="text-muted-foreground">
                  {t('web.movingParts.integratedInOrca', 'Integrated in Orca')}
                </p>
                <p className="flex items-center gap-1.5 font-medium">
                  <LogInIcon aria-hidden className="size-4" />
                  {t('web.movingParts.crmSignIn', 'CRM sign-in')}
                </p>
              </div>
            </div>
            {showStorage && (
              <div data-diagram-node="local-storage" className={cn(localBranch, 'text-left')}>
                <MovingPartsStorageDiagram highlighted={step === INTRODUCED_AT.storage} />
                <p className="mt-3 text-left text-sm leading-relaxed">
                  {t(
                    'web.movingParts.storageContext',
                    'Dev and Build share the host’s Orca chat journal. Resuming a provider session uses its native history and launch context.'
                  )}
                </p>
              </div>
            )}
          </>
        )}
      </MovingPartsLocalDiagram>
      {showAssignments && (
        <>
          <DiagramConnection
            label={t('web.movingParts.crmAccessRequests', 'SamCRM access requests')}
          />
          <div
            data-diagram-node="crm-backend"
            className={cn(
              'rounded-xl border border-border bg-card px-3 py-3 text-card-foreground sm:px-6',
              step === INTRODUCED_AT.assignments && 'border-muted-foreground/60'
            )}
          >
            <DiagramNodeHeader
              icon={<ServerIcon className="size-4" />}
              title={t('web.movingParts.crmBackend', 'CRM backend')}
              highlighted={step === INTRODUCED_AT.assignments}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              {t('web.movingParts.assignedSubscriptions', 'Subscription assignments')}
            </p>
            <ul className="mt-3 grid grid-cols-2 gap-2">
              <li className="flex min-w-0 items-center gap-2 rounded-md bg-muted px-2 py-2 text-xs">
                <span aria-hidden className="shrink-0">
                  <OpenAIIcon />
                </span>
                {t('web.movingParts.codexSubscription', 'Codex subscription')}
              </li>
              <li className="flex min-w-0 items-center gap-2 rounded-md bg-muted px-2 py-2 text-xs">
                <span aria-hidden className="shrink-0">
                  <ClaudeIcon />
                </span>
                {t('web.movingParts.claudeSubscription', 'Claude subscription')}
              </li>
            </ul>
          </div>
        </>
      )}
      {showBuildTest && (
        <>
          <DiagramConnection
            label={t('web.movingParts.authorizedCrmAccess', 'Authorized CRM access')}
          />
          <div
            data-diagram-node="shubham-alter"
            className={cn(
              'rounded-xl border border-border bg-card px-3 py-3 text-card-foreground sm:px-6',
              step === INTRODUCED_AT.buildTest && 'border-muted-foreground/60'
            )}
          >
            <DiagramNodeHeader
              icon={<LaptopIcon className="size-4" />}
              title={t('web.movingParts.shubhamAlterPc', 'Shubham Alter')}
              highlighted={step === INTRODUCED_AT.buildTest}
            />
            <div className="mx-auto mt-3 w-fit rounded-md border border-border bg-muted px-3 py-2 text-center">
              <p className="flex items-center justify-center gap-2 text-sm font-medium">
                <OrcaLogoSettingsIcon className="size-5 shrink-0" />
                {t('web.movingParts.orcaBuild', 'Orca Build')}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t('web.movingParts.plannedInstallTest', 'Planned installation and testing')}
              </p>
            </div>
            <div
              aria-hidden
              className="mx-auto h-3 w-1/2 border-b border-muted-foreground/60 before:mx-auto before:block before:h-full before:w-0 before:border-l before:border-muted-foreground/60"
            />
            <ul className="grid grid-cols-2 gap-2">
              <li className="flex min-w-0 flex-col">
                <div aria-hidden className="mx-auto h-3 w-0 border-l border-muted-foreground/60" />
                <p className="flex flex-1 items-center gap-2 rounded-md bg-muted px-2 py-2 text-xs">
                  <MessageSquareIcon aria-hidden className="size-4 shrink-0" />
                  {t('web.movingParts.alterLocalChats', 'Local chats on this PC')}
                </p>
              </li>
              <li className="flex min-w-0 flex-col">
                <div aria-hidden className="mx-auto h-3 w-0 border-l border-muted-foreground/60" />
                <p className="flex flex-1 items-center gap-2 rounded-md bg-muted px-2 py-2 text-xs">
                  <LogInIcon aria-hidden className="size-4 shrink-0" />
                  {t('web.movingParts.crmSignIn', 'CRM sign-in')}
                </p>
              </li>
            </ul>
          </div>
        </>
      )}
      {step >= FIRST_PLANNED_STEP && <MovingPartsPlannedDiagram step={step} />}
    </div>
  )
}
