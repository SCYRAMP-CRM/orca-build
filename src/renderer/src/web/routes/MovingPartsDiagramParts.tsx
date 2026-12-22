import { useTranslate } from '@/i18n/use-translate'

export function DiagramNodeHeader({
  icon,
  title,
  highlighted
}: {
  icon: React.ReactNode
  title: string
  highlighted: boolean
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <header className="flex items-center justify-between gap-2">
      <h3 className="flex min-w-0 items-center gap-2 text-left text-sm font-semibold">
        <span aria-hidden>{icon}</span>
        {title}
      </h3>
      {highlighted && (
        <p className="shrink-0 rounded-md bg-accent px-2 py-1 text-xs font-medium text-accent-foreground">
          {t('web.movingParts.addedLayer', 'Added')}
        </p>
      )}
    </header>
  )
}

export function DiagramConnection({ label }: { label: string }): React.JSX.Element {
  return (
    <div className="flex flex-col items-center text-center">
      <div aria-hidden className="h-3 w-0 border-l border-muted-foreground/60" />
      <p className="px-2 text-xs text-muted-foreground">{label}</p>
      <div aria-hidden className="h-3 w-0 border-l border-muted-foreground/60" />
    </div>
  )
}
