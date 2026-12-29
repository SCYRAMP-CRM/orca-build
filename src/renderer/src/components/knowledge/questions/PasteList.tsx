import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useKnowledge } from '../KnowledgeContext'
import type { AnswerCheck } from '../knowledge-types'
import { readPastedList, repeated, type PastedAnswer } from './paste-list'

type Choice = 'save' | 'replace' | 'skip'
type Seen = { answer: AnswerCheck | null }
const keyOf = (row: PastedAnswer): string => `${row.q}\n${row.text}`

/** Several at once: nothing is written before the list below the field was seen and saved. */
export function PasteList({ onDone }: { onDone: () => void }): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const [pasted, setPasted] = useState('')
  const [seen, setSeen] = useState<ReadonlyMap<string, Seen>>(new Map())
  const [chosen, setChosen] = useState<ReadonlyMap<string, Choice>>(new Map())
  const [saved, setSaved] = useState<number | null>(null)
  const rows = useMemo(() => readPastedList(pasted), [pasted])
  const twice = useMemo(() => repeated(rows), [rows])

  useEffect(() => {
    let left = false
    const timer = window.setTimeout(() => {
      void (async () => {
        for (const row of rows) {
          const key = keyOf(row)
          if (row.text === '') {
            continue
          }
          const answer = await session
            .request('question.check', { q: row.q, text: row.text })
            .catch(() => null)
          if (left) {
            return
          }
          setSeen((now) => (now.has(key) ? now : new Map(now).set(key, { answer })))
        }
      })()
    }, 250)
    return () => {
      left = true
      window.clearTimeout(timer)
    }
  }, [rows, session])

  const choiceOf = (row: PastedAnswer, i: number): Choice => {
    const verdict = seen.get(keyOf(row))?.answer?.check.verdict
    return (
      chosen.get(keyOf(row)) ??
      (twice[i] || verdict === 'same' || verdict === 'contradiction' ? 'skip' : 'save')
    )
  }
  const going = rows.filter((row, i) => choiceOf(row, i) !== 'skip')
  const looking = rows.some((row) => row.text !== '' && !seen.has(keyOf(row)))
  const busy = saved !== null

  const save = async (): Promise<void> => {
    let done = 0
    setSaved(0)
    for (const [i, row] of rows.entries()) {
      const choice = choiceOf(row, i)
      if (choice === 'skip') {
        continue
      }
      const old = seen.get(keyOf(row))?.answer?.check.found[0]?.fact
      try {
        await (row.text === ''
          ? session.request('question.note', { q: row.q, from: 'typed' })
          : session.request('question.answer', {
              q: row.q,
              text: row.text,
              ...(choice === 'replace' && old ? { replace: old } : { anyway: true })
            }))
        done++
        setSaved(done)
      } catch {
        session.say(
          t('web.knowledge.questions.stopped', '{{done}} saved, then it stopped at: {{question}}', {
            done,
            question: row.q
          }),
          true
        )
        setSaved(null)
        // What is saved already would be there twice.
        setSeen(new Map())
        setChosen(new Map())
        return
      }
    }
    await session.sync().catch(() => undefined)
    session.say(t('web.knowledge.questions.savedMany', '{{done}} saved', { done }))
    onDone()
  }

  const label = t('web.knowledge.questions.paste', 'Paste questions with their answers')
  return (
    <section aria-label={label} className="knowledge-questions-new">
      <textarea
        autoFocus
        rows={rows.length > 0 ? 3 : 6}
        value={pasted}
        disabled={busy}
        aria-label={label}
        placeholder={`${label}\n\n${t('web.knowledge.questions.example', 'What is our notice period? 60 days')}`}
        className="knowledge-field scrollbar-sleek w-full rounded-md px-3 py-2 text-sm"
        onChange={(event) => setPasted(event.target.value)}
      />
      {rows.length > 0 ? (
        <ul className="knowledge-questions-preview scrollbar-sleek">
          {rows.map((row, i) => (
            <PreviewRow
              key={`${i}-${keyOf(row)}`}
              row={row}
              twice={twice[i]!}
              seen={seen.get(keyOf(row))}
              choice={choiceOf(row, i)}
              onChoice={(choice) => setChosen((now) => new Map(now).set(keyOf(row), choice))}
            />
          ))}
        </ul>
      ) : null}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={going.length === 0 || looking || busy}
          onClick={() => void save()}
        >
          {busy
            ? t('web.knowledge.questions.saving', 'Saved {{done}} of {{count}}', {
                done: saved,
                count: going.length
              })
            : t('web.knowledge.questions.saveMany', 'Save {{count}}', { count: going.length })}
        </Button>
        <Button type="button" size="sm" variant="ghost-muted" disabled={busy} onClick={onDone}>
          {t('web.knowledge.questions.cancel', 'Cancel')}
        </Button>
      </div>
    </section>
  )
}

function PreviewRow({
  row,
  twice,
  seen,
  choice,
  onChoice
}: {
  row: PastedAnswer
  twice: boolean
  seen: Seen | undefined
  choice: Choice
  onChoice: (choice: Choice) => void
}): React.JSX.Element {
  const t = useTranslate()
  const answer = seen?.answer
  const best = answer?.check.found[0]
  const verdict = answer?.check.verdict
  const other = verdict === 'contradiction' && best?.fact
  const on = other ? 'replace' : 'save'
  const what =
    row.text === ''
      ? t('web.knowledge.questions.staysOpen', 'No answer yet: stays open')
      : twice
        ? t('web.knowledge.questions.twice', 'Twice in this list')
        : !seen
          ? t('web.knowledge.checking', 'Looking whether it is already there…')
          : verdict === 'same'
            ? t('web.knowledge.alreadyThere', 'Already there')
            : other
              ? t('web.knowledge.questions.says', 'The library says: {{text}}', { text: best.text })
              : answer?.place
                ? t('web.knowledge.questions.goesTo', 'Goes to {{name}}', {
                    name: answer.place.name
                  })
                : t('web.knowledge.questions.goesToAnswers', 'Goes to Answers, placed tonight')
  return (
    <li className="knowledge-line">
      <label className="flex cursor-pointer items-start gap-3 py-2">
        <input
          type="checkbox"
          className="knowledge-questions-check"
          checked={choice !== 'skip'}
          onChange={(event) => onChoice(event.target.checked ? on : 'skip')}
        />
        <span className="min-w-0 flex-1 break-words">
          <span className="block font-medium">{row.q}</span>
          {row.text ? <span className="block">{answer?.text ?? row.text}</span> : null}
          <span className="knowledge-dim block text-xs">
            {what}
            {other && choice === 'replace'
              ? ` · ${t('web.knowledge.questions.takesPlace', 'yours takes its place')}`
              : ''}
          </span>
        </span>
      </label>
    </li>
  )
}
