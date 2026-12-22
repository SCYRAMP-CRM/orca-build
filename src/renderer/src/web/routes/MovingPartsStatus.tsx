import { useId } from 'react'
import { useTranslate } from '@/i18n/use-translate'

/** Where the dated decisions stand; Features carries the same states. */
export function MovingPartsStatus(): React.JSX.Element {
  const t = useTranslate()
  const headingId = useId()
  const items = [
    {
      title: t('web.movingParts.statusChristopher', 'Christopher mode switch'),
      state: t(
        'web.movingParts.statusChristopherState',
        'Removed from Dev and published out of the laptop Build. Your laptop needs Update to get that, and this is not confirmed there. The Christopher steps here stay as the plan.'
      )
    },
    {
      title: t('web.movingParts.statusOneChat', 'One chat per workspace'),
      state: t(
        'web.movingParts.statusOneChatState',
        'Live on this PC: every extra chat has its own workspace, and a second chat is refused or gets a new workspace. Published for the laptop, which needs Update; not confirmed there.'
      )
    },
    {
      title: t('web.movingParts.statusAgents', 'Agents page'),
      state: t(
        'web.movingParts.statusAgentsState',
        'Built and tested privately with made-up people and Floors. Not on Dev, Build or the laptop; needs your yes to release.'
      )
    },
    {
      title: t('web.movingParts.statusSteps', 'Steps 8 and 9'),
      state: t('web.movingParts.statusStepsState', 'Planned, not built.')
    },
    {
      title: t('web.movingParts.statusBots', 'Step 10: bot and skill storage'),
      state: t('web.movingParts.statusBotsState', 'Decided, not built.')
    }
  ]
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border border-border bg-card px-4 py-3 text-card-foreground"
    >
      <h3 id={headingId} className="text-sm font-semibold">
        {t('web.movingParts.statusTitle', 'Where things stand on 16 Dec 2026')}
      </h3>
      <dl className="mt-2 space-y-2 text-sm leading-relaxed">
        {items.map((item) => (
          <div key={item.title}>
            <dt className="font-medium">{item.title}</dt>
            <dd className="text-muted-foreground">{item.state}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
