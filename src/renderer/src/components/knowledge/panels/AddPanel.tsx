import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { isSentence } from '../box-choice'
import { useKnowledge } from '../KnowledgeContext'
import type { Check, Ref } from '../knowledge-types'
import { Heading, PanelFrame } from './PanelFrame'

/** "Already there?": nothing is written until this panel is sure or was told what to do. */
export function AddPanel({
  text,
  check,
  fact
}: {
  text: string
  check: Check | null
  fact?: Ref
}): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const sentence = fact !== undefined || isSentence(text)
  const place = fact ?? check?.place?.parent ?? null
  const best = check?.found[0]

  const addNode = (parent: Ref | null): void => void session.addNode(text, parent?.id ?? null, true)
  const addFact = (node: Ref): void =>
    void session
      .apply(
        async () => {
          const answer = await session.request('fact.add', { node: node.id, text, anyway: true })
          return { change: answer.result === 'added' ? answer.change : 0 }
        },
        t('web.knowledge.factAdded', 'Added to {{name}}', { name: node.name })
      )
      .then((ok) => (ok ? session.jump(node.id) : undefined))

  const where = fact ? (
    <Button type="button" size="sm" onClick={() => addFact(fact)}>
      {t('web.knowledge.addAsFact', 'Add to {{name}}', { name: fact.name })}
    </Button>
  ) : (
    <div className="flex flex-wrap gap-2">
      {sentence && place ? (
        <Button type="button" size="sm" onClick={() => addFact(place)}>
          {t('web.knowledge.addAsFact', 'Add to {{name}}', { name: place.name })}
        </Button>
      ) : null}
      <Button
        type="button"
        size="sm"
        variant={sentence && place ? 'outline' : 'default'}
        onClick={() => addNode(place)}
      >
        {place
          ? t('web.knowledge.addBelow', 'New node below {{name}}', { name: place.name })
          : t('web.knowledge.addStart', 'New node at the start')}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => session.place({ kind: 'add', text })}
      >
        {t('web.knowledge.otherPlace', 'Other place')}
      </Button>
    </div>
  )

  return (
    <PanelFrame title={text}>
      {check === null ? (
        <p role="status" className="knowledge-dim">
          {t('web.knowledge.checking', 'Looking whether it is already there…')}
        </p>
      ) : check.verdict === 'same' && best ? (
        <div role="status" className="space-y-3">
          <Heading text={t('web.knowledge.alreadyThere', 'Already there')} />
          <Found found={best} />
          <Button
            type="button"
            size="sm"
            variant="ghost-muted"
            className="-ml-3"
            onClick={() => (sentence ? addFact(fact ?? best.node) : addNode(place ?? null))}
          >
            {t('web.knowledge.addAnyway', 'Add it anyway')}
          </Button>
        </div>
      ) : check.verdict === 'contradiction' && best?.fact ? (
        <div role="status" className="space-y-3">
          <Heading text={t('web.knowledge.saysOther', 'The tree says something else')} />
          <Found found={best} />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() =>
                void session
                  .apply(
                    () => session.request('fact.replace', { id: best.fact!, text }),
                    t('web.knowledge.factReplaced', 'New from now on')
                  )
                  .then((ok) => (ok ? session.jump(best.node.id) : undefined))
              }
            >
              {t('web.knowledge.newRight', 'The new one, from now on')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void session.jump(best.node.id)}
            >
              {t('web.knowledge.oldRight', 'The old one stays')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => addFact(fact ?? best.node)}
            >
              {t('web.knowledge.both', 'Both')}
            </Button>
          </div>
        </div>
      ) : check.verdict === 'unsure' && best ? (
        <div role="status" className="space-y-3">
          <Heading text={t('web.knowledge.oneOfThese', 'Is it one of these?')} />
          {check.found.map((one) => (
            <Found key={`${one.node.id}-${one.fact ?? ''}`} found={one} />
          ))}
          <Heading text={t('web.knowledge.noneOfThese', 'No, it is new')} />
          {where}
        </div>
      ) : (
        <div role="status" className="space-y-3">
          <Heading text={t('web.knowledge.isNew', 'New')} />
          {where}
        </div>
      )}
    </PanelFrame>
  )
}

function Found({ found }: { found: Check['found'][number] }): React.JSX.Element {
  const session = useKnowledge()
  return (
    <button
      type="button"
      className="knowledge-card-button"
      onClick={() => void session.jump(found.node.id)}
    >
      <span>{found.text}</span>
      <span className="knowledge-dim text-xs">{found.path.join(' › ')}</span>
    </button>
  )
}
