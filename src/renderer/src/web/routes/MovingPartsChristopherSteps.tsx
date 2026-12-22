import { useId } from 'react'
import { Badge } from '@/components/ui/badge'
import { useTranslate } from '@/i18n/use-translate'
import { plannedStepTitles } from './moving-parts-planned-steps'

/** Every Christopher step by name; Features lists the same seven with the same states. */
export function MovingPartsChristopherSteps(): React.JSX.Element {
  const t = useTranslate()
  const headingId = useId()
  const planned = plannedStepTitles(t)
  const steps = [
    {
      title: t('web.movingParts.localPc', 'Local PC'),
      executed: true,
      discussed: t(
        'web.movingParts.christopherStep1',
        'Orca Dev and Build on this PC, the Update button, and local Codex and Claude chats signed in with your email.'
      ),
      state: t('web.movingParts.christopherStep1State', 'In use on this PC.')
    },
    {
      title: t('web.movingParts.crmTitle', 'SamCRM inside Orca'),
      executed: true,
      discussed: t(
        'web.movingParts.christopherStep2',
        'The SamCRM frontend inside Orca, used with your CRM sign-in.'
      ),
      state: t(
        'web.movingParts.christopherStep2State',
        'Live on Dev and checked with disposable accounts. The Build on this PC does not have it yet.'
      )
    },
    {
      title: t('web.movingParts.crmSubscriptionsTitle', 'CRM-managed subscription access'),
      executed: false,
      discussed: t(
        'web.movingParts.christopherStep3',
        'Claude and Codex access assigned in CRM and picked by your CRM identity.'
      ),
      state: t(
        'web.movingParts.christopherStep3State',
        'Only rehearsed privately with stand-in identities. The new usage page is built and tested privately, not on AWS or released.'
      )
    },
    {
      title: t('web.movingParts.buildTestTitle', 'Install and test the Build on Shubham Alter'),
      executed: false,
      discussed: t(
        'web.movingParts.christopherStep4',
        'Install the Build on Shubham Alter, sign in to CRM and test chats with the assigned subscriptions.'
      ),
      state: t('web.movingParts.christopherStep4State', 'No test on that PC is confirmed.')
    },
    {
      title: planned[5],
      executed: false,
      discussed: t(
        'web.movingParts.christopherStep5',
        'The chat name and workspace name are kept in the database.'
      ),
      state: t(
        'web.movingParts.christopherStep5State',
        'Built and tested privately. Not on AWS or released.'
      )
    },
    {
      title: planned[6],
      executed: false,
      discussed: t(
        'web.movingParts.christopherStep6',
        'Object storage on Google Drive, with each chat shown as local and synced, or local only.'
      ),
      state: t('web.movingParts.christopherStep6State', 'Planned, not built.')
    },
    {
      title: planned[7],
      executed: false,
      discussed: t(
        'web.movingParts.christopherStep7',
        'Fork anyone’s chat from its synced JSONL file on Drive.'
      ),
      state: t('web.movingParts.christopherStep7State', 'Planned, not built.')
    }
  ]
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h3 id={headingId} className="text-base font-semibold">
        {t('web.movingParts.christopherStepsTitle', 'Christopher mode: Steps 1 to 7')}
      </h3>
      <ol className="divide-y divide-border rounded-xl border border-border bg-card text-card-foreground">
        {steps.map((step, index) => (
          <li key={step.title} className="space-y-1 px-4 py-3 text-sm leading-relaxed">
            <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
              <a
                className="min-w-0 font-semibold underline underline-offset-4"
                href={`?page=features&tab=moving-parts&step=${index + 1}`}
              >
                {t('web.movingParts.christopherStepName', 'Step {{number}}: {{title}}', {
                  number: index + 1,
                  title: step.title
                })}
              </a>
              <Badge variant={step.executed ? 'success' : 'outline'}>
                {step.executed
                  ? t('web.features.executed', 'Executed')
                  : t('web.features.toBeExecuted', 'To be executed')}
              </Badge>
            </div>
            <p>{step.discussed}</p>
            <p className="text-muted-foreground">{step.state}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
