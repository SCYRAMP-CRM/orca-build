import { Button } from '@/components/ui/button'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { dateAndTime, shortDate } from '../knowledge-dates'
import { useKnowledge } from '../KnowledgeContext'
import { KnowledgeMarkdown } from '../KnowledgeMarkdown'
import type { Answer, Card, Figures } from '../knowledge-types'
import { Heading, PanelFrame } from './PanelFrame'

export function AnswerPanel({
  q,
  answer
}: {
  q: string
  answer: Answer | null
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const session = useKnowledge()
  return (
    <PanelFrame title={q}>
      {answer === null ? (
        <p role="status" className="knowledge-dim">
          {t('web.knowledge.looking', 'Looking in the tree…')}
        </p>
      ) : (
        <>
          <div role="status">
            {answer.kind === 'not_in_tree' ? (
              <p className="font-semibold">{t('web.knowledge.notInTree', 'Not in the tree')}</p>
            ) : null}
            {answer.kind === 'not_in_tree' && answer.text === '' ? (
              <p>{t('web.knowledge.notKnown', 'The tree does not know this yet.')}</p>
            ) : (
              <KnowledgeMarkdown text={answer.text} />
            )}
            {answer.asOf ? (
              <p className="knowledge-dim mt-1 text-xs">
                {t('web.knowledge.asOf', 'as of {{time}}', {
                  time: dateAndTime(answer.asOf, locale)
                })}
              </p>
            ) : null}
          </div>
          {answer.figures ? <FigureTable figures={answer.figures} locale={locale} /> : null}
          {answer.used.length > 0 ? (
            <div>
              <Heading text={t('web.knowledge.sources', 'Where this comes from')} />
              <ul>
                {answer.used.map((one) => (
                  <li key={`${one.node}-${one.fact ?? ''}`} className="knowledge-line">
                    <button
                      type="button"
                      className="knowledge-item knowledge-item-two"
                      onClick={() => void session.jump(one.node)}
                    >
                      <span>{session.store.get(one.node)?.card.name ?? one.text}</span>
                      <span className="knowledge-dim text-left text-xs">
                        {[
                          one.text.split('\n')[0].replace(/\.$/, ''),
                          one.source?.title,
                          shortDate(one.source?.at ?? null, locale)
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {answer.choices.length > 0 ? <Choices cards={answer.choices} /> : null}
          {answer.kind === 'not_in_tree' ? (
            <>
              <Button
                type="button"
                variant="outline"
                className="w-full justify-start"
                onClick={() =>
                  void session.guarded(async () => {
                    await session.request('question.note', { q, from: 'typed' })
                    session.say(t('web.knowledge.questionAdded', 'Added to the questions list'))
                  })
                }
              >
                {t('web.knowledge.addToQuestions', 'Add to the questions list')}
              </Button>
              {answer.nearest.length > 0 ? (
                <div>
                  <Heading text={t('web.knowledge.nearest', 'Nearest')} />
                  <Choices cards={answer.nearest} />
                </div>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </PanelFrame>
  )
}

function Choices({ cards }: { cards: Card[] }): React.JSX.Element {
  const session = useKnowledge()
  return (
    <div className="space-y-2">
      {cards.map((card) => (
        <Button
          key={card.id}
          type="button"
          variant="outline"
          className="w-full justify-start"
          onClick={() => void session.jump(card.id)}
        >
          <span className="truncate">{card.name}</span>
        </Button>
      ))}
    </div>
  )
}

function FigureTable({ figures, locale }: { figures: Figures; locale: string }): React.JSX.Element {
  const t = useTranslate()
  return (
    <div>
      <Heading text={figures.title} />
      <table className="w-full">
        <tbody>
          {figures.rows.map((row) => (
            <tr key={row.label} className="knowledge-line">
              <th scope="row" className="py-2 text-left font-normal">
                {row.label}
                <span className="knowledge-dim text-xs"> {row.count}</span>
              </th>
              <td className="py-2 text-right tabular-nums">
                {row.value.toLocaleString(locale)}
                {row.unit ? ` ${row.unit}` : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {figures.changedSince ? (
        <p className="knowledge-dim mt-1 text-xs">
          {t('web.knowledge.changedSince', '{{count}} records changed since then.', {
            count: figures.changedSince
          })}
        </p>
      ) : null}
    </div>
  )
}
