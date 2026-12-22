import { ArrowUpRightIcon, CloudIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { webDevDestinationUrl } from './web-route'

export function GoogleDriveStorage({ agentic = false }: { agentic?: boolean }): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-5">
      <div className="flex items-center gap-2">
        <CloudIcon className="size-5 text-muted-foreground" aria-hidden />
        <h3 className="font-semibold">{t('settings.drive.google', 'Google Drive')}</h3>
      </div>
      <p className="text-sm leading-relaxed">
        {t(
          'web.storage.manual',
          'Open Google Drive in a new tab to browse, upload and download files with your Google account.'
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild>
          <a href="https://drive.google.com/" target="_blank" rel="noopener noreferrer">
            {t('web.storage.open', 'Open Google Drive')}
            <ArrowUpRightIcon aria-hidden />
          </a>
        </Button>
        <Button asChild variant="outline">
          <a href={webDevDestinationUrl(window.location.pathname, 'drive')}>
            {t('web.storage.settings', 'Drive settings')}
          </a>
        </Button>
      </div>
      <div className="space-y-1 border-t border-border pt-3 text-sm">
        <p className="font-medium">{t('web.storage.syncOff', 'Automatic sync is off')}</p>
        <p className="leading-relaxed text-muted-foreground">
          {agentic
            ? t(
                'web.storage.agentic',
                'Agentic includes manual Drive access and the chat sync planned in Steps 6 and 7. Syncing other selected files across devices is a future option that would require your approval.'
              )
            : t(
                'web.storage.christopher',
                'Today Orca only uses Drive when you open it. Step 6 plans chat sync to Drive, and Step 7 plans forking a synced chat from its JSONL file. Provider credentials are never synced.'
              )}
        </p>
      </div>
    </div>
  )
}
