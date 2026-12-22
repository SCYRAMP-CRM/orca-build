import { useId } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { MovingPartsChristopherSteps } from './MovingPartsChristopherSteps'
import { MovingPartsStatus } from './MovingPartsStatus'
import { MovingPartsAws } from './MovingPartsAws'

export function MovingPartsOverview({
  headingId,
  showIntro = true,
  children
}: {
  headingId: string
  showIntro?: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const optionsHeadingId = useId()
  const local = t('web.movingParts.overviewLocal', 'Local')
  const sync = t('web.movingParts.overviewOptionalSync', 'Optional sync')
  const neverSynced = t('web.movingParts.overviewNeverSynced', 'Never synced')
  const chatSync = t('web.movingParts.overviewChatSync', 'Local, or local and synced')
  const yes = (
    <>
      <span aria-hidden>✅</span>
      <span className="sr-only">{t('web.movingParts.overviewYes', 'Yes')}</span>
    </>
  )
  const no = (
    <>
      <span aria-hidden>❌</span>
      <span className="sr-only">{t('web.movingParts.overviewNo', 'No')}</span>
    </>
  )
  const rows: [feature: string, christopher: React.ReactNode, agentic: React.ReactNode][] = [
    [
      t('web.movingParts.steps', 'Steps'),
      t('web.movingParts.overviewStepRange', '1–7'),
      t('web.movingParts.overviewLaterSteps', '8 onwards')
    ],
    [t('web.movingParts.overviewOrcaApplication', 'Orca application'), local, local],
    [t('web.movingParts.overviewCrmLogin', 'CRM login'), yes, yes],
    [t('web.movingParts.overviewManagedSubscriptions', 'CRM-managed AI subscriptions'), yes, yes],
    [t('web.movingParts.overviewDevices', 'Multiple devices'), no, yes],
    [t('web.movingParts.overviewDeviceStatus', 'Device online status'), no, yes],
    [t('web.movingParts.overviewCrossComputerChat', 'Cross-computer chat'), no, yes],
    [
      t('web.movingParts.overviewProjects', 'Floors'),
      local,
      t('web.movingParts.overviewSharedDirectory', 'Shared directory')
    ],
    [t('web.movingParts.overviewChatHistory', 'Chat history'), chatSync, chatSync],
    [
      t('web.movingParts.overviewBotMemory', 'Bot memory'),
      local,
      t('web.movingParts.overviewBotDrive', 'On Drive, local copy')
    ],
    [t('web.movingParts.overviewDocuments', 'Documents'), local, sync],
    [t('web.movingParts.storageAttachments', 'Attachments'), local, sync],
    [t('web.movingParts.storageSettings', 'Settings'), local, sync],
    [
      t('web.movingParts.overviewGoogleDrive', 'Google Drive'),
      <a
        key="drive-manual"
        className="underline underline-offset-4"
        href="?page=features&tab=moving-parts&step=storage"
      >
        {t('web.storage.manualLabel', 'Manual, chat sync planned')}
      </a>,
      <a
        key="drive-agentic"
        className="underline underline-offset-4"
        href="?page=features&tab=moving-parts&compare=sync"
      >
        {t('web.storage.agenticLabel', 'Chat sync, other sync optional later')}
      </a>
    ],
    [
      t('web.movingParts.overviewProviderCredentials', 'Provider credentials'),
      neverSynced,
      neverSynced
    ],
    [t('web.movingParts.overviewAppUpdates', 'App updates'), yes, yes]
  ]

  return (
    <>
      {showIntro && (
        <p className="text-sm leading-relaxed text-muted-foreground">
          {t(
            'web.movingParts.overviewNote',
            'This comparison describes the plan. Chat sync to Drive is not built yet. Both modes can use online CRM and provider services.'
          )}
        </p>
      )}
      {showIntro && <MovingPartsStatus />}
      {showIntro && <MovingPartsAws />}
      {showIntro && <MovingPartsChristopherSteps />}
      <p className="text-sm leading-relaxed">
        {t(
          'web.storage.christopherSetup',
          'Christopher uses serverless automatically. Both modes include Google Drive. Chats stay on this PC today; Steps 6 and 7 plan syncing them to Drive and forking them.'
        )}
      </p>
      <div className="overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
        <table
          aria-labelledby={headingId}
          className="w-full table-fixed text-left text-sm leading-snug wrap-anywhere"
        >
          <colgroup>
            <col className="w-[38%] sm:w-[40%]" />
            <col className="w-[34%] sm:w-[30%]" />
            <col className="w-[28%] sm:w-[30%]" />
          </colgroup>
          <thead className="border-b border-border bg-muted">
            <tr>
              <th scope="col" className="px-2 py-2.5 font-semibold sm:px-4">
                {t('web.movingParts.overviewFeature', 'Feature')}
              </th>
              <th scope="col" className="px-2 py-2.5 font-semibold sm:px-4">
                {t('web.movingParts.overviewChristopher', 'Christopher')}
              </th>
              <th scope="col" className="px-2 py-2.5 font-semibold sm:px-4">
                {t('web.movingParts.overviewAgentic', 'Agentic')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map(([feature, christopher, agentic]) => (
              <tr key={feature}>
                <th scope="row" className="px-2 py-2 align-top font-medium sm:px-4">
                  {feature}
                </th>
                <td className="px-2 py-2 align-top sm:px-4">{christopher}</td>
                <td className="px-2 py-2 align-top sm:px-4">{agentic}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section aria-labelledby={optionsHeadingId} className="space-y-3">
        <h3 id={optionsHeadingId} className="text-base font-semibold">
          {t('web.movingParts.agenticOptions', 'Agentic options')}
        </h3>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {t(
            'web.movingParts.agenticOptionsNote',
            'Either option would still need Orca presence, CRM permissions, and chat routing.'
          )}
        </p>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 rounded-xl border border-border bg-card px-4 py-3 text-card-foreground">
            <dt className="text-sm font-semibold">
              {t('web.movingParts.agenticServerless', 'Serverless')}
            </dt>
            <dd className="text-sm leading-relaxed">
              {t(
                'web.movingParts.agenticServerlessDescription',
                'AWS would handle presence and messaging. Peer transfers and remote control would require custom implementation if added.'
              )}
            </dd>
          </div>
          <div className="space-y-1 rounded-xl border border-border bg-card px-4 py-3 text-card-foreground">
            <dt className="text-sm font-semibold">
              {t('web.movingParts.agenticHeadscale', 'Headscale')}
            </dt>
            <dd className="text-sm leading-relaxed">
              {t(
                'web.movingParts.agenticHeadscaleDescription',
                'Each PC would run a client on a self-hosted private network. Compatible tools could handle file transfers and Remote Desktop.'
              )}
            </dd>
          </div>
        </dl>
        {children}
      </section>
    </>
  )
}
