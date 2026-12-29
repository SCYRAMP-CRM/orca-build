import { useCallback, useEffect, useRef, useState } from 'react'
import { useKnowledge, useKnowledgeState } from '../KnowledgeContext'
import type { Question } from '../knowledge-types'

export type QuestionState = 'open' | 'answered'
export type QuestionList = {
  questions: Question[]
  open: number
  answered: number
  more: (() => void) | null
}

const PAGE = 50

/** The questions of one kind, brought up to date whenever the library changes. */
export function useQuestions(state: QuestionState, q: string): QuestionList | null {
  const session = useKnowledge()
  const { data } = useKnowledgeState()
  const [size, setSize] = useState(PAGE)
  const [list, setList] = useState<(QuestionList & { of: string }) | null>(null)
  const turn = useRef(0)
  const of = `${state} ${q}`
  const more = useCallback(() => setSize((now) => now + PAGE), [])

  useEffect(() => {
    const mine = ++turn.current
    const timer = window.setTimeout(
      () => {
        void session
          .request('question.list', { state, limit: Math.min(200, size), ...(q ? { q } : {}) })
          .then((answer) => {
            if (turn.current === mine) {
              setList({ ...answer, more: answer.next && size < 200 ? more : null, of })
            }
          })
          .catch(() => undefined)
      },
      q ? 80 : 0
    )
    return () => window.clearTimeout(timer)
  }, [session, state, q, size, data, more, of])

  return list
}

/** How many wait for an answer: the number on the button of the page. */
export function useOpenQuestions(): number {
  const session = useKnowledge()
  const { data, owner, status } = useKnowledgeState()
  const [count, setCount] = useState(0)
  useEffect(() => {
    if (!owner || status !== 'ready') {
      return
    }
    let left = false
    void session
      .request('question.list', { state: 'open', limit: 1 })
      .then((answer) => {
        if (!left) {
          setCount(answer.open)
        }
      })
      .catch(() => undefined)
    return () => {
      left = true
    }
  }, [session, data, owner, status])
  return count
}
