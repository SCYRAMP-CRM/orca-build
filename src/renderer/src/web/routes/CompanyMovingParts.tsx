import { ArrowRightIcon, MonitorIcon, PackageIcon, PlugIcon } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { MovingPartsOverview } from './MovingPartsOverview'
import { useFeatureInventory } from './feature-log'

export function CompanyMovingParts(): React.JSX.Element {
  const t = useTranslate()
  const { entries } = useFeatureInventory('company')
  const dev = entries.get('channel:dev')
  const build = entries.get('channel:build')
  const connection = entries.get('channel:connection')

  return (
    <section className="h-full overflow-y-auto scrollbar-sleek" aria-labelledby="company-parts">
      <div className="mx-auto max-w-3xl space-y-5 px-4 py-5 sm:px-8 sm:py-8">
        <header className="space-y-1">
          <p className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
            {t('web.movingParts.main', 'Main')}
          </p>
          <h1 id="company-parts" className="text-xl font-semibold">
            {t('web.features.companyParts', 'Company moving parts')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(
              'web.features.companyPlan',
              'This is the plan for a separate Company environment. Switching tabs leaves the active connection unchanged.'
            )}
          </p>
        </header>
        <div className="flex flex-col items-stretch gap-3 sm:flex-row">
          <article className="flex-1 space-y-2 rounded-xl border border-border bg-card p-4">
            <MonitorIcon className="size-5 text-muted-foreground" aria-hidden />
            <h2 className="font-medium">{dev?.title}</h2>
            <p className="text-sm text-muted-foreground">{dev?.description}</p>
          </article>
          <ArrowRightIcon
            className="size-4 rotate-90 self-center text-muted-foreground sm:rotate-0"
            aria-hidden
          />
          <article className="flex-1 space-y-2 rounded-xl border border-border bg-card p-4">
            <PackageIcon className="size-5 text-muted-foreground" aria-hidden />
            <h2 className="font-medium">{build?.title}</h2>
            <p className="text-sm text-muted-foreground">{build?.description}</p>
          </article>
        </div>
        <article className="flex gap-3 rounded-xl border border-dashed border-border p-4">
          <PlugIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <div>
            <h2 className="text-sm font-medium">{connection?.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{connection?.description}</p>
          </div>
        </article>
      </div>
    </section>
  )
}

export function MovingPartsDifferences(): React.JSX.Element {
  const t = useTranslate()
  return (
    <section className="h-full overflow-y-auto scrollbar-sleek" aria-labelledby="mode-differences">
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-5 sm:px-8 sm:py-7">
        <h1 className="text-xl font-semibold" id="mode-differences">
          {t('web.features.compareModes', 'Christopher vs Agentic')}
        </h1>
        <p className="text-sm leading-relaxed">
          {t(
            'web.features.modeDifference',
            'Christopher keeps chats and floors on one PC. Agentic would let you see your other devices and use a chat on its original PC. Content sync would remain optional.'
          )}
        </p>
        <MovingPartsOverview headingId="mode-differences" showIntro={false}>
          <a
            href="?page=features&tab=moving-parts&compare=network"
            className="inline-flex items-center gap-2 text-sm font-medium underline underline-offset-4"
          >
            {t('web.features.networkComparison', 'Compare Serverless and Headscale')}
            <ArrowRightIcon aria-hidden className="size-4" />
          </a>
        </MovingPartsOverview>
      </div>
    </section>
  )
}
