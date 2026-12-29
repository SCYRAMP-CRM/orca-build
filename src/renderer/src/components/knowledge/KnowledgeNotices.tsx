import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useKnowledge, useKnowledgeState } from './KnowledgeContext'
import { dateAndTime } from './knowledge-dates'

export function Problem(): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const { problem } = useKnowledgeState()
  const closed = problem === 'forbidden' || problem === 'not_found'
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-6 text-center">
      <p>
        {closed
          ? t('web.knowledge.notForYou', 'The knowledge tree is not open to you on this computer.')
          : t('web.knowledge.unreachable', 'The knowledge tree does not answer.')}
      </p>
      {closed ? null : (
        <Button type="button" variant="outline" onClick={() => session.retry()}>
          {t('web.knowledge.retry', 'Try again')}
        </Button>
      )}
    </div>
  )
}

/** What stands where the tree will be while there is none. */
export function FirstThing({
  right,
  bottom
}: {
  right: number
  bottom: number
}): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const { structures, structure } = useKnowledgeState()
  const blank = structures.find((one) => one.id === structure)?.kind === 'blank'
  const [text, setText] = useState('')
  const label = t('web.knowledge.firstThing', 'Type the first thing')
  return (
    <div
      className="pointer-events-none absolute top-0 left-0 z-10 flex items-center justify-center p-6"
      style={{ right, bottom }}
    >
      <form
        className="pointer-events-auto w-full max-w-64 space-y-2 text-center"
        onSubmit={(event) => {
          event.preventDefault()
          if (text.trim()) {
            void session.addNode(text.trim(), null, false)
          }
        }}
      >
        <input
          value={text}
          aria-label={label}
          placeholder={label}
          className="knowledge-field h-10 w-full rounded-md px-3 text-sm"
          onChange={(event) => setText(event.target.value)}
        />
        {blank ? (
          <p className="knowledge-dim text-sm">
            {t('web.knowledge.orDrag', 'or drag something from the list')}
          </p>
        ) : null}
      </form>
    </div>
  )
}

/** One line at the bottom: what was just done and Undo, where the next press goes, or which version is shown. */
export function Notice(): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const session = useKnowledge()
  const { placing, done, at, differences, structures, structure } = useKnowledgeState()
  const legend = useMemo(
    () =>
      structures.find((one) => one.id === structure)?.kind === 'changes'
        ? (['moved', 'yours', 'new'] as const)
        : (['moved', 'yours'] as const),
    [structures, structure]
  )

  useEffect(() => {
    if (!done) {
      return
    }
    const timer = window.setTimeout(() => session.clearDone(), 7000)
    return () => window.clearTimeout(timer)
  }, [done, session])

  if (placing) {
    return (
      <div role="status" className="knowledge-notice knowledge-notice-free">
        <span>
          {placing.kind === 'branch'
            ? t('web.knowledge.pressBranch', 'Press the branch to take.')
            : t('web.knowledge.pressPlace', 'Press where {{name}} goes.', {
                name: placing.kind === 'move' ? placing.card.name : placing.text
              })}
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={() => session.place(null)}>
          {t('web.knowledge.cancel', 'Cancel')}
        </Button>
      </div>
    )
  }
  if (done) {
    return (
      <div role="status" className="knowledge-notice knowledge-notice-free">
        <span>{done.text}</span>
        {done.change !== null ? (
          <Button type="button" variant="outline" size="sm" onClick={() => void session.undo()}>
            {t('web.knowledge.undo', 'Undo')}
          </Button>
        ) : (
          <Button type="button" variant="ghost" size="sm" onClick={() => session.clearDone()}>
            {t('web.knowledge.close', 'Close')}
          </Button>
        )}
      </div>
    )
  }
  if (at) {
    return (
      <div role="status" className="knowledge-notice knowledge-notice-free">
        <span>
          {t('web.knowledge.lookingAt', 'As it was on {{date}}', {
            date: dateAndTime(at.at, locale)
          })}
        </span>
        <Button type="button" variant="outline" size="sm" onClick={() => void session.look(null)}>
          {t('web.knowledge.backToNow', 'Back to now')}
        </Button>
      </div>
    )
  }
  if (differences) {
    const words = {
      moved: t('web.knowledge.legend.moved', 'moved by you'),
      yours: t('web.knowledge.legend.yours', 'yours, added by you'),
      new: t('web.knowledge.legend.new', 'new, not placed by you yet')
    }
    return (
      <div className="knowledge-notice knowledge-legend">
        {legend.map((one) => (
          <span key={one} data-mark={one}>
            {words[one]}
          </span>
        ))}
      </div>
    )
  }
  return null
}
