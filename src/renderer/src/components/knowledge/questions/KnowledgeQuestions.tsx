import { useEffect, useRef, useState } from 'react'
import { ListPlusIcon, PlusIcon, SearchIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { AnswerForm } from './AnswerForm'
import { PasteList } from './PasteList'
import { QuestionRow } from './QuestionRow'
import './questions.css'
import { useQuestions, type QuestionState } from './use-questions'

/** What was asked and not answered, and every answer given: the place to put answers into the library. */
export function KnowledgeQuestions({
  onClose,
  onOpen
}: {
  onClose: () => void
  /** Opens the node an answer stands in. */
  onOpen: (node: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [state, setState] = useState<QuestionState>('open')
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState<'one' | 'list' | null>(null)
  const [opened, setOpened] = useState<string | null>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const found = useQuestions(state, q.trim())

  useEffect(() => title.current?.focus({ preventScroll: true }), [])

  const toggle = (id: string): void => setOpened((now) => (now === id ? null : id))
  // The next one opens by itself, so a row of questions can be answered without the mouse.
  const next = (id: string): void => {
    const rows = found?.questions ?? []
    const at = rows.findIndex((one) => one.id === id)
    setOpened(state === 'open' ? (rows[at + 1]?.id ?? null) : null)
    list.current?.querySelector<HTMLElement>(`[data-question="${id}"]`)?.focus()
  }
  const tab = (one: QuestionState, label: string): React.JSX.Element => (
    <button
      type="button"
      className="knowledge-tab"
      aria-pressed={state === one}
      onClick={() => {
        setState(one)
        setOpened(null)
      }}
    >
      {label}
    </button>
  )
  const search = t('web.knowledge.questions.search', 'Search questions')
  return (
    <section
      aria-label={t('web.knowledge.questions.title', 'Questions')}
      className="knowledge-questions scrollbar-sleek"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault()
          event.stopPropagation()
          if (opened) {
            const row = list.current?.querySelector<HTMLElement>(`[data-question="${opened}"]`)
            setOpened(null)
            row?.focus()
          } else if (adding === 'one') {
            setAdding(null)
          } else if (!adding) {
            onClose()
          }
        }
      }}
    >
      <div className="mx-auto w-full max-w-2xl px-4 pt-3 pb-20 text-sm">
        <header className="flex items-center gap-2">
          <h2 ref={title} tabIndex={-1} className="flex-1 text-lg font-semibold outline-none">
            {t('web.knowledge.questions.title', 'Questions')}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="pointer-coarse:size-11"
            aria-label={t('web.knowledge.close', 'Close')}
            onClick={onClose}
          >
            <XIcon aria-hidden />
          </Button>
        </header>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t('web.knowledge.show', 'Show')} className="knowledge-tabs">
            {tab(
              'open',
              t('web.knowledge.questions.open', 'Open {{count}}', { count: found?.open ?? 0 })
            )}
            {tab(
              'answered',
              t('web.knowledge.questions.answered', 'Answered {{count}}', {
                count: found?.answered ?? 0
              })
            )}
          </div>
          <span className="flex gap-2 sm:ml-auto">
            <Button
              type="button"
              variant="outline"
              className="knowledge-touch"
              aria-pressed={adding === 'one'}
              onClick={() => setAdding(adding === 'one' ? null : 'one')}
            >
              <PlusIcon aria-hidden />
              {t('web.knowledge.questions.add', 'Add')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="knowledge-touch"
              aria-pressed={adding === 'list'}
              onClick={() => setAdding(adding === 'list' ? null : 'list')}
            >
              <ListPlusIcon aria-hidden />
              {t('web.knowledge.questions.addList', 'Paste a list')}
            </Button>
          </span>
        </div>
        {adding === 'one' ? <AddOne onOpen={onOpen} /> : null}
        {adding === 'list' ? <PasteList onDone={() => setAdding(null)} /> : null}
        <div className="relative mt-3">
          <SearchIcon
            aria-hidden
            className="knowledge-dim pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          />
          <input
            type="search"
            value={q}
            aria-label={search}
            placeholder={search}
            className="knowledge-field knowledge-touch h-10 w-full rounded-md pr-3 pl-9"
            onChange={(event) => setQ(event.target.value)}
          />
        </div>
        {found && found.questions.length === 0 ? (
          <p className="knowledge-dim py-8 text-center">
            {q.trim()
              ? t('web.knowledge.questions.noneFound', 'Nothing found')
              : state === 'open'
                ? t('web.knowledge.questions.noneOpen', 'Every question has its answer.')
                : t('web.knowledge.questions.noneAnswered', 'No answers yet')}
          </p>
        ) : null}
        <ul ref={list} className="mt-1">
          {found?.questions.map((question) => (
            <QuestionRow
              key={question.id}
              question={question}
              open={opened === question.id}
              onToggle={() => toggle(question.id)}
              onSaved={() => next(question.id)}
              onOpen={onOpen}
            />
          ))}
        </ul>
        {found?.more ? (
          <Button type="button" variant="ghost-muted" className="mt-2 w-full" onClick={found.more}>
            {t('web.knowledge.questions.showMore', 'Show more')}
          </Button>
        ) : null}
      </div>
    </section>
  )
}

/** A question and its answer from nothing; after saving, the next one can be typed at once. */
function AddOne({ onOpen }: { onOpen: (node: string) => void }): React.JSX.Element {
  const t = useTranslate()
  const [q, setQ] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const answer = useRef<HTMLTextAreaElement>(null)
  const label = t('web.knowledge.questions.question', 'Question')
  return (
    <section
      aria-label={t('web.knowledge.questions.add', 'Add')}
      className="knowledge-questions-new"
    >
      <input
        ref={field}
        autoFocus
        value={q}
        aria-label={label}
        placeholder={label}
        className="knowledge-field knowledge-touch h-10 w-full rounded-md px-3"
        onChange={(event) => setQ(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            answer.current?.focus()
          }
        }}
      />
      <AnswerForm
        question={{ q }}
        inputRef={answer}
        onOpen={onOpen}
        onSaved={() => {
          setQ('')
          field.current?.focus()
        }}
      />
    </section>
  )
}
