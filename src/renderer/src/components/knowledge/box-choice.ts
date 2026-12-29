import type { Hit } from './knowledge-types'

export type BoxChoice = { kind: 'node'; hit: Hit } | { kind: 'ask' } | { kind: 'add' }

const QUESTION =
  /^(how|what|who|when|where|why|which|whose|is|are|do|does|did|can|show|open|i want|kya|kaun|kab|kahan|kaise|kitna|kitne)\b/i

/** What the one box offers, best first: it finds, asks and adds, so the order decides what Enter does. */
export function boxChoices(text: string, hits: readonly Hit[], mayAdd: boolean): BoxChoice[] {
  const wanted = text.trim()
  if (wanted === '') {
    return []
  }
  const nodes: BoxChoice[] = hits.map((hit) => ({ kind: 'node', hit }))
  const ask: BoxChoice = { kind: 'ask' }
  const add: BoxChoice[] = mayAdd ? [{ kind: 'add' }] : []
  if (wanted.endsWith('?') || (QUESTION.test(wanted) && wanted.includes(' '))) {
    return [ask, ...nodes, ...add]
  }
  if (hits.some((hit) => hit.why === 'name')) {
    return [...nodes, ask, ...add]
  }
  // A sentence that is no name and no question is something to remember.
  return [...add, ask, ...nodes]
}

/** A short text is a node of its own, a sentence is a fact in a node. */
export function isSentence(text: string): boolean {
  return text.trim().split(/\s+/).length > 5 || /[.!]$/.test(text.trim())
}
