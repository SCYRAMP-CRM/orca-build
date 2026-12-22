import { useId } from 'react'
import { useTranslate } from '@/i18n/use-translate'

/** Where AWS sits: what Orca already uses there, and what is only planned. */
export function MovingPartsAws(): React.JSX.Element {
  const t = useTranslate()
  const headingId = useId()
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border border-border bg-card px-4 py-3 text-sm leading-relaxed text-card-foreground"
    >
      <h3 id={headingId} className="font-semibold">
        {t('web.movingParts.awsTitle', 'Where AWS sits')}
      </h3>
      <p>{t('web.movingParts.awsIntro', 'The CRM backend runs on AWS Lambda.')}</p>
      <dl className="mt-2 space-y-2">
        <div>
          <dt className="font-medium">{t('web.movingParts.awsLiveTitle', 'In use now')}</dt>
          <dd className="text-muted-foreground">
            {t(
              'web.movingParts.awsLive',
              'Orca Dev uses that AWS API for CRM sign-in, records and CRM documents. The CRM database is Neon.'
            )}
            <p className="mt-1">
              {t(
                'web.movingParts.awsNames',
                'Chat and workspace names (Step 5): the two tables are in Neon and the backend part is live on AWS, checked on 17 Dec. Connecting two computers with a real CRM sign-in is not checked yet.'
              )}
            </p>
          </dd>
        </div>
        <div>
          <dt className="font-medium">{t('web.movingParts.awsPlannedTitle', 'Not on AWS yet')}</dt>
          <dd className="text-muted-foreground">
            <ul className="list-disc pl-5">
              <li>
                {t(
                  'web.movingParts.awsSubscriptions',
                  'Checking subscriptions and the usage page (Step 3): built and tested privately. Handing one out is waiting for your decision.'
                )}
              </li>
            </ul>
          </dd>
        </div>
      </dl>
      <p className="mt-2">
        {t(
          'web.movingParts.awsRule',
          'Code goes to AWS only after it is tested separately and you approve it.'
        )}
      </p>
    </section>
  )
}
