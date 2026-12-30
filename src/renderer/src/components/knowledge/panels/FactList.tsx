import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { shortDate } from '../knowledge-dates'
import { useKnowledge, useKnowledgeState } from '../KnowledgeContext'
import type { Fact } from '../knowledge-types'
import { Heading } from './PanelFrame'

/** `owner`: whether the person looking is the owner; someone else must not read "you" beside the owner's words. */
export function saidBy(t: Translate, by: string, owner: boolean): string {
  return by === 'owner'
    ? owner
      ? t('web.knowledge.by.you', 'you')
      : t('web.knowledge.by.owner', 'the owner')
    : by === 'ai'
      ? t('web.knowledge.by.ai', 'written by AI')
      : t('web.knowledge.by.other', 'a colleague')
}

export function FactList({
  node,
  name,
  facts,
  ended,
  mayEdit,
  mayAdd
}: {
  node: string
  name: string
  facts: Fact[]
  ended: Fact[]
  mayEdit: boolean
  mayAdd: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const session = useKnowledge()
  const [showOld, setShowOld] = useState(false)
  const [text, setText] = useState('')
  if (facts.length === 0 && ended.length === 0 && !mayAdd) {
    return null
  }
  function add(): void {
    const wanted = text.trim()
    if (!wanted) {
      return
    }
    void session
      .apply(async () => {
        const answer = await session.request('fact.add', { node, text: wanted })
        if (answer.result === 'check') {
          session.openPanel({
            kind: 'add',
            text: wanted,
            parent: node,
            check: answer.check,
            fact: { id: node, name }
          })
          return { change: 0 }
        }
        return answer
      }, null)
      .then((ok) => (ok ? setText('') : undefined))
  }
  return (
    <div>
      <Heading text={t('web.knowledge.facts', 'Facts')} count={facts.length} />
      <ul>
        {facts.map((fact) => (
          <FactRow key={fact.id} fact={fact} mayEdit={mayEdit} />
        ))}
        {showOld
          ? ended.map((fact) => <FactRow key={fact.id} fact={fact} mayEdit={false} />)
          : null}
      </ul>
      {ended.length > 0 ? (
        <Button
          type="button"
          variant="ghost-muted"
          size="xs"
          className="-ml-2"
          aria-expanded={showOld}
          onClick={() => setShowOld(!showOld)}
        >
          {showOld
            ? t('web.knowledge.hideOld', 'Hide what was true before')
            : t('web.knowledge.showOld', '{{count}} that were true before', {
                defaultValue_one: '{{count}} that was true before',
                count: ended.length
              })}
        </Button>
      ) : null}
      {mayAdd ? (
        <form
          className="mt-1"
          onSubmit={(event) => {
            event.preventDefault()
            add()
          }}
        >
          <input
            value={text}
            aria-label={t('web.knowledge.addFact', 'Add a fact')}
            placeholder={t('web.knowledge.addFact', 'Add a fact')}
            enterKeyHint="done"
            className="knowledge-field h-9 w-full rounded-md px-3 text-sm"
            onChange={(event) => setText(event.target.value)}
          />
        </form>
      ) : null}
    </div>
  )
}

function FactRow({ fact, mayEdit }: { fact: Fact; mayEdit: boolean }): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const session = useKnowledge()
  const { owner } = useKnowledgeState()
  const [draft, setDraft] = useState<string | null>(null)
  const dates = fact.until
    ? t('web.knowledge.wasTrue', '{{from}} to {{until}}', {
        from: shortDate(fact.from, locale),
        until: shortDate(fact.until, locale)
      })
    : t('web.knowledge.since', 'since {{date}}', { date: shortDate(fact.from, locale) })
  if (draft !== null) {
    return (
      <li className="knowledge-line space-y-2 py-2">
        <input
          autoFocus
          value={draft}
          aria-label={t('web.knowledge.fact', 'Fact')}
          className="knowledge-field h-9 w-full rounded-md px-3 text-sm"
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="xs"
            disabled={!draft.trim() || draft.trim() === fact.text}
            onClick={() =>
              void session.apply(
                () => session.request('fact.replace', { id: fact.id, text: draft.trim() }),
                t('web.knowledge.factReplaced', 'New from now on')
              )
            }
          >
            {t('web.knowledge.fromNow', 'True from now on')}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() =>
              void session.apply(
                () => session.request('fact.end', { id: fact.id }),
                t('web.knowledge.factEnded', 'No longer true')
              )
            }
          >
            {t('web.knowledge.noLonger', 'No longer true')}
          </Button>
          <Button type="button" size="xs" variant="ghost" onClick={() => setDraft(null)}>
            {t('web.knowledge.cancel', 'Cancel')}
          </Button>
        </div>
      </li>
    )
  }
  return (
    <li className="knowledge-line py-2">
      <div className="flex items-baseline justify-between gap-3">
        {mayEdit ? (
          <button
            type="button"
            className="knowledge-row-button"
            onClick={() => setDraft(fact.text)}
          >
            {fact.text}
          </button>
        ) : (
          <span className={fact.until ? 'knowledge-dim' : undefined}>{fact.text}</span>
        )}
      </div>
      <p className="knowledge-dim text-xs">
        {[
          dates,
          saidBy(t, fact.by, owner),
          fact.source.title,
          fact.old ? t('web.knowledge.mayBeOld', 'may be old') : null
        ]
          .filter(Boolean)
          .join(', ')}
      </p>
    </li>
  )
}
