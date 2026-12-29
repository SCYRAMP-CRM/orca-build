import { XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useKnowledge } from '../KnowledgeContext'

export function PanelFrame({
  title,
  above,
  children
}: {
  title: string
  above?: React.ReactNode
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  return (
    <section aria-label={title} className="flex h-full flex-col">
      <header className="flex items-start gap-2 px-4 pt-3 pb-2">
        <div className="min-w-0 flex-1 pt-1">
          <h2 className="text-lg leading-6 font-semibold break-words">{title}</h2>
          {above}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('web.knowledge.close', 'Close')}
          onClick={() => session.openPanel(null)}
        >
          <XIcon aria-hidden />
        </Button>
      </header>
      <div className="scrollbar-sleek min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pt-1 pb-6 text-sm">
        {children}
      </div>
    </section>
  )
}

export function PathLine({ path }: { path: { id: string; name: string }[] }): React.JSX.Element {
  const session = useKnowledge()
  return (
    <div className="knowledge-dim mt-0.5 flex flex-wrap items-center gap-x-1 text-xs">
      {path.map((one, i) => (
        <span key={one.id} className="flex items-center gap-x-1">
          {i > 0 ? <span aria-hidden>›</span> : null}
          <button
            type="button"
            className="knowledge-path-step"
            onClick={() => void session.jump(one.id)}
          >
            {one.name}
          </button>
        </span>
      ))}
    </div>
  )
}

export function Heading({ text, count }: { text: string; count?: number }): React.JSX.Element {
  return (
    <h3 className="mb-1 text-sm font-semibold">
      {text}
      {count === undefined ? null : <span className="knowledge-dim font-normal"> {count}</span>}
    </h3>
  )
}
