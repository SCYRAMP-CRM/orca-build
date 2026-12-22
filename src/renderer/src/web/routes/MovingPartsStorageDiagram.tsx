import { useId } from 'react'
import { CloudIcon, FolderOpenIcon, Link2Icon } from 'lucide-react'
import { ClaudeIcon, OpenAIIcon } from '@/components/status-bar/accounts/provider-icons'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

export function MovingPartsStorageDiagram({
  highlighted
}: {
  highlighted: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const captionId = useId()
  const categories = [
    t('web.movingParts.storageChats', 'Chats'),
    t('web.movingParts.storageBots', 'Bots and memory'),
    t('web.movingParts.storageAttachments', 'Attachments'),
    t('web.movingParts.storageSettings', 'Settings'),
    t('web.movingParts.storageTerminalHistory', 'Terminal history')
  ]
  return (
    <figure
      aria-labelledby={captionId}
      className={cn(
        'rounded-xl border border-border bg-card text-card-foreground',
        highlighted && 'border-muted-foreground/60'
      )}
    >
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-border px-4 py-3 sm:px-6">
        <h3 id={captionId} className="text-base font-semibold">
          {t('web.movingParts.storageTitle', 'Centralized Storage')}
        </h3>
        <div className="flex items-center gap-2 text-xs">
          <p className="text-muted-foreground">
            {t('web.movingParts.storageProposed', 'Proposed')}
          </p>
          {highlighted && (
            <p className="rounded-md bg-accent px-2 py-1 font-medium text-accent-foreground">
              {t('web.movingParts.addedLayer', 'Added')}
            </p>
          )}
        </div>
      </figcaption>
      <div className="mx-auto max-w-lg px-3 py-4 sm:px-6 sm:py-5">
        <div className="mb-3 rounded-lg border border-border p-3 sm:p-4">
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <CloudIcon aria-hidden className="size-4" />
            {t('settings.drive.google', 'Google Drive')}
          </h4>
          <p className="mt-1 text-xs text-muted-foreground">
            {t('web.storage.manualDiagram', 'Manual file access. Chat sync comes in Step 6.')}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-muted px-3 py-3 sm:px-4">
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <FolderOpenIcon aria-hidden className="size-4 shrink-0" />
            {t('web.movingParts.storageFolder', 'Orca Data')}
          </h4>
          <p className="mt-1 text-xs text-muted-foreground">
            {t('web.movingParts.storageLocation', 'One local folder')}
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {categories.map((category) => (
              <li
                key={category}
                className="rounded-md bg-card px-2 py-1 text-xs text-card-foreground"
              >
                {category}
              </li>
            ))}
          </ul>
        </div>
        <div
          aria-hidden
          className="mx-auto h-4 w-0 border-l border-dashed border-muted-foreground/60"
        />
        <div className="rounded-lg border border-dashed border-muted-foreground/60 px-3 py-3 sm:px-4">
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <Link2Icon aria-hidden className="size-4 shrink-0" />
            {t('web.movingParts.storageProviderHistories', 'Native provider histories')}
          </h4>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-xs">
            <li className="flex items-center gap-1.5">
              <span aria-hidden>
                <ClaudeIcon />
              </span>
              {t('web.movingParts.claude', 'Claude')}
            </li>
            <li className="flex items-center gap-1.5">
              <span aria-hidden>
                <OpenAIIcon />
              </span>
              {t('web.movingParts.codex', 'Codex')}
            </li>
          </ul>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {t(
              'web.movingParts.storageProviderPlan',
              'Linked initially, with optional migration later.'
            )}
          </p>
        </div>
      </div>
    </figure>
  )
}
