import { useState } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useKnowledge } from '../KnowledgeContext'
import { shortDate } from '../knowledge-dates'
import type { Question } from '../knowledge-types'
import { AnswerForm } from './AnswerForm'

/** A question of the list. Pressed, it opens to the field for its answer, or for a better one. */
export function QuestionRow({
  question,
  open,
  onToggle,
  onSaved,
  onOpen
}: {
  question: Question
  open: boolean
  onToggle: () => void
  onSaved: () => void
  onOpen: (node: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const locale = useIntlLocale()
  const [busy, setBusy] = useState(false)
  const { answer, node, fact, wordings } = question
  const others = wordings.filter((one) => one !== question.text)
  const run = (what: () => Promise<{ change: number }>, text: string): void => {
    setBusy(true)
    void session.apply(what, text).finally(() => setBusy(false))
  }
  return (
    <li className="knowledge-line">
      <button
        type="button"
        aria-expanded={open}
        className="knowledge-question"
        data-question={question.id}
        onClick={onToggle}
      >
        <span className="min-w-0 flex-1">
          <span className="block font-medium break-words">{question.text}</span>
          {answer ? <span className="mt-0.5 block break-words">{answer}</span> : null}
          <span className="knowledge-dim mt-0.5 block text-xs">
            {answer && node
              ? `${node.name} · ${shortDate(fact?.source.at ?? null, locale)}`
              : `${askedText(t, question)} · ${shortDate(question.lastAt, locale)}`}
          </span>
        </span>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            'knowledge-dim mt-0.5 size-4 shrink-0 transition-transform',
            open && 'rotate-180'
          )}
        />
      </button>
      {open ? (
        <div className="space-y-2 pb-4">
          {others.length > 0 ? (
            <p className="knowledge-dim text-xs">
              {t('web.knowledge.questions.also', 'Also asked: {{list}}', {
                list: others.join(' · ')
              })}
            </p>
          ) : null}
          <AnswerForm
            question={{ id: question.id, q: question.text }}
            {...(answer && fact ? { correct: { fact: fact.id, text: answer, node } } : {})}
            autoFocus
            onSaved={onSaved}
            onOpen={onOpen}
          >
            {answer && node && fact ? (
              <>
                <Button type="button" size="sm" variant="outline" onClick={() => onOpen(node.id)}>
                  {t('web.knowledge.questions.inTree', 'Show in tree')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost-muted"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => session.request('fact.end', { id: fact.id }),
                      t('web.knowledge.questions.ended', 'Answer removed')
                    )
                  }
                >
                  {t('web.knowledge.questions.end', 'Remove answer')}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="ghost-muted"
                disabled={busy}
                onClick={() =>
                  run(
                    () => session.request('question.drop', { id: question.id }),
                    t('web.knowledge.questions.dropped', 'Question removed')
                  )
                }
              >
                {t('web.knowledge.questions.drop', 'Not needed')}
              </Button>
            )}
          </AnswerForm>
        </div>
      ) : null}
    </li>
  )
}

function askedText(t: ReturnType<typeof useTranslate>, { times, askedIn }: Question): string {
  const count = Math.max(1, times)
  if (askedIn === 'call') {
    return count === 1
      ? t('web.knowledge.questions.callOnce', 'Asked once, in a call')
      : t('web.knowledge.questions.call', 'Asked {{times}} times, last in a call', { times: count })
  }
  if (askedIn === 'chat') {
    return count === 1
      ? t('web.knowledge.questions.chatOnce', 'Asked once, in a chat')
      : t('web.knowledge.questions.chat', 'Asked {{times}} times, last in a chat', { times: count })
  }
  return count === 1
    ? t('web.knowledge.questions.typedOnce', 'Written down')
    : t('web.knowledge.questions.typed', 'Asked {{times}} times', { times: count })
}
