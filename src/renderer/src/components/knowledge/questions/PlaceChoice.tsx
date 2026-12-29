import { useEffect, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useKnowledge, useKnowledgeState } from '../KnowledgeContext'
import type { Hit, Ref } from '../knowledge-types'

/** Where the answer goes. The engine names the place; it can be changed by typing another name. */
export function PlaceChoice({
  place,
  onPlace
}: {
  place: Ref | null
  onPlace: (place: Ref) => void
}): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const { structure } = useKnowledgeState()
  const [text, setText] = useState<string | null>(null)
  const [hits, setHits] = useState<Hit[]>([])
  const [active, setActive] = useState(0)
  const listId = useId()

  useEffect(() => {
    const q = text?.trim() ?? ''
    let left = false
    const timer = window.setTimeout(() => {
      void (
        q === ''
          ? Promise.resolve({ hits: [] })
          : session.request('search', { structure, q, typing: true, limit: 6 })
      )
        .then((answer) => {
          if (!left) {
            setHits(answer.hits)
            setActive(0)
          }
        })
        .catch(() => undefined)
    }, 50)
    return () => {
      left = true
      window.clearTimeout(timer)
    }
  }, [text, structure, session])

  const take = (hit: Hit | undefined): void => {
    if (hit) {
      onPlace({ id: hit.card.id, name: hit.card.name })
      setText(null)
    }
  }

  if (text === null) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
        <span className="knowledge-dim">
          {place
            ? t('web.knowledge.questions.goesTo', 'Goes to {{name}}', { name: place.name })
            : t('web.knowledge.questions.goesToAnswers', 'Goes to Answers, placed tonight')}
        </span>
        <Button type="button" variant="link" size="xs" className="px-0" onClick={() => setText('')}>
          {t('web.knowledge.questions.changePlace', 'Change')}
        </Button>
      </div>
    )
  }
  const label = t('web.knowledge.questions.findPlace', 'Where does it belong?')
  return (
    <div className="relative w-full max-w-72">
      <input
        autoFocus
        role="combobox"
        aria-expanded={hits.length > 0}
        aria-controls={listId}
        aria-activedescendant={hits.length > 0 ? `${listId}-${active}` : undefined}
        aria-label={label}
        placeholder={label}
        value={text}
        className="knowledge-field knowledge-touch h-9 w-full rounded-md px-3 text-sm"
        onChange={(event) => setText(event.target.value)}
        onBlur={() => setText(null)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const by = event.key === 'ArrowDown' ? 1 : -1
            setActive((now) => Math.max(0, Math.min(hits.length - 1, now + by)))
          } else if (event.key === 'Enter') {
            event.preventDefault()
            take(hits[active])
          } else if (event.key === 'Escape') {
            event.preventDefault()
            setText(null)
          }
        }}
      />
      {hits.length > 0 ? (
        <ul id={listId} role="listbox" aria-label={label} className="knowledge-menu">
          {hits.map((hit, i) => (
            <li
              key={hit.card.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={cn('knowledge-option', i === active && 'knowledge-option-active')}
              onPointerDown={(event) => {
                event.preventDefault()
                take(hit)
              }}
            >
              <span className="block truncate">{hit.card.name}</span>
              <span className="knowledge-dim block truncate text-xs">
                {hit.path.map((one) => one.name).join(' › ')}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
