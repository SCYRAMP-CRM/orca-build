import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useKnowledge } from '../KnowledgeContext'
import { KnowledgeError, type AnswerCheck, type Ref } from '../knowledge-types'
import { AnswerField } from './AnswerField'
import { PlaceChoice } from './PlaceChoice'
import { FoundFact } from './FoundFact'

const WAIT_MS = 350

/** One answer: where it goes, whether the library says it already or says otherwise, and the button that saves it. */
export function AnswerForm({
  question,
  correct,
  autoFocus,
  inputRef,
  onSaved,
  onOpen,
  children
}: {
  /** A question of the list has an id; a new one is only its text. */
  question: { id?: string; q: string }
  /** The answer that is being corrected: the new one takes its place without asking. */
  correct?: { fact: string; text: string; node: Ref | null }
  autoFocus?: boolean
  inputRef?: RefObject<HTMLTextAreaElement | null>
  onSaved: () => void
  onOpen: (node: string) => void
  children?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const [text, setText] = useState(correct?.text ?? '')
  const [node, setNode] = useState<Ref | null>(null)
  const [seen, setSeen] = useState<{ of: string; answer: AnswerCheck } | null>(null)
  const [saving, setSaving] = useState(false)
  const { id, q } = question
  const words = text.trim()
  const ready = words !== '' && (id !== undefined || q.trim() !== '') && words !== correct?.text
  const input = {
    ...(id ? { id } : { q: q.trim() }),
    text: words,
    ...(node ? { node: node.id } : {})
  }
  const of = JSON.stringify(input)
  const latest = useRef(of)
  useLayoutEffect(() => {
    latest.current = of
  }, [of])

  const look = async (): Promise<AnswerCheck> => {
    const answer = await session.request('question.check', input)
    if (latest.current === of) {
      setSeen({ of, answer })
    }
    return answer
  }

  const checkOnTimer = useEffectEvent(look)
  useEffect(() => {
    if (!ready) {
      return
    }
    const timer = window.setTimeout(() => void checkOnTimer().catch(() => undefined), WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [of, ready])

  const now = seen?.of === of && ready ? seen.answer : null
  const verdict = correct ? null : now?.check.verdict
  const best = now?.check.found[0]
  const stopped = best !== undefined && (verdict === 'same' || verdict === 'contradiction')

  const save = async (how: { anyway?: boolean; replace?: string } = {}): Promise<void> => {
    if (!ready || saving) {
      return
    }
    setSaving(true)
    const seenNow = now ?? (await look().catch(() => null))
    const free = correct || how.anyway || how.replace
    if (
      !free &&
      (seenNow?.check.verdict === 'same' || seenNow?.check.verdict === 'contradiction')
    ) {
      setSaving(false)
      return
    }
    const place =
      node ?? correct?.node ?? (how.replace ? seenNow?.check.found[0]?.node : seenNow?.place)
    const done = await session.apply(
      async () => {
        const answer = await session.request('question.answer', { ...input, ...how })
        if (answer.result === 'check') {
          throw new KnowledgeError('conflict', '')
        }
        return answer
      },
      t('web.knowledge.questions.saved', 'Saved in {{name}}', {
        name: place?.name ?? t('web.knowledge.questions.home', 'Answers')
      })
    )
    setSaving(false)
    if (done) {
      setText('')
      setNode(null)
      onSaved()
    }
  }
  const press = (): void => {
    if (correct) {
      void save({ replace: correct.fact })
    } else if (!stopped) {
      void save()
    }
  }

  return (
    <div className="space-y-2">
      <AnswerField
        value={text}
        onChange={setText}
        onSave={press}
        autoFocus={autoFocus}
        inputRef={inputRef}
      />
      {stopped ? (
        <div role="status" className="space-y-2">
          <p className="font-semibold">
            {verdict === 'same'
              ? t('web.knowledge.questions.already', 'The library says this already')
              : t('web.knowledge.questions.other', 'The library says something else')}
          </p>
          <FoundFact found={best} onOpen={onOpen} />
        </div>
      ) : null}
      {now?.quiet ? (
        <p role="status" className="knowledge-dim">
          {now.text.includes('[removed]')
            ? t('web.knowledge.questions.secret', 'A password or key is left out.')
            : t(
                'web.knowledge.questions.quiet',
                'This reads like an order, so it is not read aloud.'
              )}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {stopped && verdict === 'contradiction' && best.fact ? (
          <>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => void save({ replace: best.fact! })}
            >
              {t('web.knowledge.questions.replace', 'Mine is right')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => void save({ anyway: true })}
            >
              {t('web.knowledge.both', 'Both')}
            </Button>
          </>
        ) : stopped ? (
          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={() => void save({ anyway: true })}
          >
            {t('web.knowledge.questions.saveAnyway', 'Save it anyway')}
          </Button>
        ) : (
          <Button type="button" size="sm" disabled={!ready || saving} onClick={press}>
            {t('web.knowledge.questions.save', 'Save')}
          </Button>
        )}
        {children}
        {now && !stopped ? (
          <PlaceChoice place={node ?? correct?.node ?? now.place} onPlace={setNode} />
        ) : null}
      </div>
    </div>
  )
}
