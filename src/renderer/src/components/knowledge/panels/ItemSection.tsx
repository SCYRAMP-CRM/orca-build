import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { dateAndTime, shortDate } from '../knowledge-dates'
import { useKnowledge, useKnowledgeState } from '../KnowledgeContext'
import type { Item, Section } from '../knowledge-types'
import { saidBy } from './FactList'
import { saveBase64 } from './file-base64'
import { Heading } from './PanelFrame'

export function ItemSection({
  node,
  section,
  name,
  count,
  first,
  locale,
  mayEdit
}: {
  node: string
  section: Section
  name: string
  count: number
  first: Item[]
  locale: string
  mayEdit: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const [all, setAll] = useState<{
    items: Item[]
    next: string | null
    asOf: string | null
  } | null>(null)
  const items = all?.items ?? first
  const rest = count - items.length
  async function more(): Promise<void> {
    const answer = await session.request('node.section', {
      id: node,
      section,
      limit: 50,
      ...(all?.next ? { after: all.next } : {})
    })
    setAll({
      items: [...(all?.items ?? []), ...answer.items],
      next: answer.next,
      asOf: answer.asOf
    })
  }
  return (
    <div>
      <Heading text={name} count={count} />
      <ul>
        {items.map((item) => (
          <ItemRow key={item.id} item={item} locale={locale} mayEdit={mayEdit} />
        ))}
      </ul>
      {rest > 0 ? (
        <Button
          type="button"
          variant="ghost-muted"
          size="xs"
          className="-ml-2"
          onClick={() => void more().catch(() => undefined)}
        >
          {t('web.knowledge.moreItems', '{{count}} more', { count: rest })}
        </Button>
      ) : null}
      {all?.asOf ? (
        <p className="knowledge-dim text-xs">
          {t('web.knowledge.asOf', 'as of {{time}}', { time: dateAndTime(all.asOf, locale) })}
        </p>
      ) : null}
    </div>
  )
}

function ItemRow({
  item,
  locale,
  mayEdit
}: {
  item: Item
  locale: string
  mayEdit: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const { owner } = useKnowledgeState()
  const { ref } = item
  const history = item.section === 'history'
  const line = (
    <>
      <span className="min-w-0 flex-1 truncate text-left first-letter:uppercase">{item.title}</span>
      <span className="knowledge-dim shrink-0 text-xs">
        {[history && item.sub ? saidBy(t, item.sub, owner) : item.sub, shortDate(item.at, locale)]
          .filter(Boolean)
          .join(', ')}
      </span>
    </>
  )
  async function open(): Promise<void> {
    if (ref.kind === 'node') {
      await session.jump(ref.id)
    } else if (ref.kind === 'file') {
      await session.request('file.read', { id: item.id }).then(
        (file) => saveBase64(file.name, file.type, file.base64),
        (error: Error) => session.say(error.message, true)
      )
    }
  }
  const suggested = item.state === 'suggested'
  return (
    <li className="knowledge-line">
      {ref.url && /^https?:/i.test(ref.url) ? (
        <a href={ref.url} target="_blank" rel="noreferrer noopener" className="knowledge-item">
          {line}
        </a>
      ) : !history && (ref.kind === 'node' || ref.kind === 'file') ? (
        <button type="button" className="knowledge-item" onClick={() => void open()}>
          {line}
        </button>
      ) : (
        <div className="knowledge-item">{line}</div>
      )}
      {suggested && mayEdit ? (
        <div className="flex items-center gap-2 pb-2">
          <span className="knowledge-dim text-xs">
            {t('web.knowledge.suggested', 'Suggested, does it belong here?')}
          </span>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() =>
              void session.apply(
                () => session.request('attach.decide', { id: item.id, accept: true }),
                t('web.knowledge.linked', 'Linked')
              )
            }
          >
            {t('web.knowledge.yes', 'Yes')}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() =>
              void session.apply(
                () => session.request('attach.decide', { id: item.id, accept: false }),
                t('web.knowledge.notLinked', 'Not linked')
              )
            }
          >
            {t('web.knowledge.no', 'No')}
          </Button>
        </div>
      ) : null}
    </li>
  )
}
