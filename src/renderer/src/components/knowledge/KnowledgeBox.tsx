import { useEffect, useId, useRef, useState } from 'react'
import { SearchIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { boxChoices, type BoxChoice } from './box-choice'
import { useKnowledge, useKnowledgeState } from './KnowledgeContext'
import type { Hit } from './knowledge-types'

/** The one box of the page: it finds a node, asks a question, or adds what was typed. */
export function KnowledgeBox({
  inputRef
}: {
  inputRef: React.RefObject<HTMLInputElement | null>
}): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const { structure, at, placing, panel, selected, mayAdd } = useKnowledgeState()
  const [text, setText] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const asked = useRef(0)
  const listId = useId()
  const choices = open ? boxChoices(text, hits, mayAdd && at === null) : []
  const shown = placing ? choices.filter((choice) => choice.kind === 'node') : choices

  useEffect(() => {
    const q = text.trim()
    const turn = ++asked.current
    if (q === '') {
      setHits([])
      return
    }
    const timer = window.setTimeout(() => {
      session
        .request('search', { structure, q, typing: true, limit: 7 })
        .then((answer) => {
          if (asked.current === turn) {
            setHits(answer.hits)
          }
        })
        .catch(() => undefined)
    }, 50)
    return () => window.clearTimeout(timer)
  }, [text, structure, session])

  function leave(): void {
    setText('')
    setHits([])
    setOpen(false)
    setActive(0)
  }

  function take(choice: BoxChoice): void {
    const wanted = text.trim()
    leave()
    inputRef.current?.blur()
    if (choice.kind === 'node') {
      const { id } = choice.hit.card
      const node = session.store.get(id)
      if (placing) {
        void session
          .jump(id, false)
          .then(() => session.store.get(id) ?? node)
          .then((found) => (found ? session.press(found) : undefined))
      } else {
        void session.jump(id)
      }
    } else if (choice.kind === 'ask') {
      void session.ask(wanted, null)
    } else {
      const parent = panel?.kind === 'node' ? selected : null
      session.openPanel({ kind: 'add', text: wanted, parent, check: null })
      void session.check(wanted, parent)
    }
  }

  const label = placing
    ? t('web.knowledge.findPlace', 'Find the place')
    : at
      ? t('web.knowledge.findOnly', 'Find a node')
      : mayAdd
        ? t('web.knowledge.box', 'Find, add or ask')
        : t('web.knowledge.boxView', 'Find or ask')

  return (
    <div className="relative w-full">
      <SearchIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-(--kt-dim)"
      />
      <input
        ref={inputRef}
        value={text}
        role="combobox"
        aria-label={label}
        aria-expanded={shown.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={shown.length > 0 ? `${listId}-${active}` : undefined}
        placeholder={label}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="go"
        className="knowledge-field h-10 w-full rounded-md pr-9 pl-9 text-sm"
        onChange={(event) => {
          setText(event.target.value)
          setOpen(true)
          setActive(0)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) {
            return
          }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const step = event.key === 'ArrowDown' ? 1 : -1
            setActive((active + step + shown.length) % Math.max(1, shown.length))
          } else if (event.key === 'Enter' && shown[active]) {
            event.preventDefault()
            take(shown[active])
          } else if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            leave()
            inputRef.current?.blur()
          }
        }}
      />
      {text ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="absolute top-1/2 right-1 -translate-y-1/2"
          aria-label={t('web.knowledge.clear', 'Clear')}
          onPointerDown={(event) => event.preventDefault()}
          onClick={leave}
        >
          <XIcon aria-hidden />
        </Button>
      ) : null}
      {shown.length > 0 ? (
        <div id={listId} role="listbox" aria-label={label} className="knowledge-menu">
          {shown.map((choice, i) => (
            <div
              key={choice.kind === 'node' ? choice.hit.card.id : choice.kind}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={cn('knowledge-option', i === active && 'knowledge-option-active')}
              onPointerDown={(event) => event.preventDefault()}
              onPointerMove={() => setActive(i)}
              onClick={() => take(choice)}
            >
              {choice.kind === 'node' ? (
                <>
                  <span className="truncate">{choice.hit.card.name}</span>
                  <span className="knowledge-dim truncate text-xs">
                    {choice.hit.snippet ??
                      choice.hit.path
                        .slice(0, -1)
                        .map((one) => one.name)
                        .join(' › ')}
                  </span>
                </>
              ) : (
                <>
                  <span className="shrink-0">
                    {choice.kind === 'ask'
                      ? t('web.knowledge.ask', 'Ask')
                      : t('web.knowledge.add', 'Add')}
                  </span>
                  <span className="knowledge-dim truncate">{text.trim()}</span>
                </>
              )}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
