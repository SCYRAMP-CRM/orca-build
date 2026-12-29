import { useEffect, useState } from 'react'
import { ListChecksIcon, WorkflowIcon } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTranslate } from '@/i18n/use-translate'
import { CompanyMovingParts, MovingPartsDifferences } from './CompanyMovingParts'
import { FeatureDifferences } from './FeatureDifferences'
import { WebMovingParts } from './WebMovingParts'
import WebFeatures from './WebFeatures'
import type { WebRoute } from './web-route'
import { runningNameText } from '../../../../shared/app-brand/app-brand'

type FeatureView = 'features' | 'moving-parts'
type Audience = 'shubham' | 'company' | 'differences'
type LocationState = { environment: Audience; view: FeatureView }

function readPage(): LocationState {
  const params = new URLSearchParams(window.location.search)
  const moving = params.get('page') === 'moving-parts' || params.get('tab') === 'moving-parts'
  const env = params.get('env')
  return {
    environment: env === 'company' || env === 'differences' ? env : 'shubham',
    view: moving ? 'moving-parts' : 'features'
  }
}

export default function WebFeaturePage({
  navigate
}: {
  navigate: (route: WebRoute) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [page, setPage] = useState(readPage)
  const title = t('web.routes.features', 'Features')
  const labels = {
    shubham: t('web.features.shubham', 'Shubham'),
    company: t('web.features.company', 'Company'),
    differences: t('web.features.differences', 'Differences')
  }
  const moving = t('web.routes.movingParts', 'Moving Parts')
  const currentTitle = `${page.view === 'features' ? title : moving} · ${labels[page.environment]}`

  useEffect(() => {
    const restore = (): void => setPage(readPage())
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  useEffect(() => {
    const previous = document.title
    document.title = runningNameText(`${currentTitle} | Orca`)
    return () => {
      document.title = previous
    }
  }, [currentTitle])

  const changePage = (next: LocationState): void => {
    const url = new URL(window.location.href)
    url.searchParams.set('page', 'features')
    url.searchParams.delete('step')
    url.searchParams.delete('compare')
    if (next.environment !== 'shubham') {
      url.searchParams.set('env', next.environment)
    } else {
      url.searchParams.delete('env')
    }
    if (next.view === 'moving-parts') {
      url.searchParams.set('tab', 'moving-parts')
    } else {
      url.searchParams.delete('tab')
    }
    window.history.pushState(null, '', url.pathname + url.search + url.hash)
    setPage(next)
  }

  return (
    <Tabs
      value={page.view}
      onValueChange={(value) =>
        changePage({
          ...page,
          view: value === 'moving-parts' ? 'moving-parts' : 'features'
        })
      }
      className="h-full min-h-0 overflow-hidden"
    >
      <div className="flex shrink-0 justify-center border-b border-border px-3 py-1">
        <TabsList
          variant="line"
          aria-label={t('web.features.view', 'View')}
          className="w-full sm:w-auto"
        >
          <TabsTrigger value="features">
            <ListChecksIcon aria-hidden />
            {title}
          </TabsTrigger>
          <TabsTrigger value="moving-parts">
            <WorkflowIcon aria-hidden />
            {moving}
          </TabsTrigger>
        </TabsList>
      </div>
      {(['features', 'moving-parts'] as const).map((view) => (
        <TabsContent key={view} value={view} className="min-h-0">
          <Tabs
            value={page.environment}
            onValueChange={(value) =>
              changePage({
                ...page,
                environment: value === 'company' || value === 'differences' ? value : 'shubham'
              })
            }
            className="h-full min-h-0"
          >
            <div className="flex shrink-0 justify-center px-2">
              <TabsList
                aria-label={t('web.features.environment', 'Environment')}
                className="w-full max-w-sm"
              >
                {(['shubham', 'company', 'differences'] as const).map((env) => (
                  <TabsTrigger key={env} value={env} className="min-w-0">
                    {labels[env]}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            <TabsContent value="shubham" className="min-h-0">
              {view === 'features' ? (
                <WebFeatures environment="shubham" navigate={navigate} />
              ) : (
                <WebMovingParts />
              )}
            </TabsContent>
            <TabsContent value="company" className="min-h-0">
              {view === 'features' ? (
                <WebFeatures environment="company" navigate={navigate} />
              ) : (
                <CompanyMovingParts />
              )}
            </TabsContent>
            <TabsContent value="differences" className="min-h-0">
              {view === 'features' ? <FeatureDifferences /> : <MovingPartsDifferences />}
            </TabsContent>
          </Tabs>
        </TabsContent>
      ))}
    </Tabs>
  )
}
