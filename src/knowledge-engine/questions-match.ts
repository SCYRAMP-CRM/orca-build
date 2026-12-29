import type { Vector } from './questions-row.ts'
import { askedWords, wantOf } from './ask-words.ts'
import type { Core } from './core.ts'
import { MODEL_NAME } from './embed.ts'
import { joinWords, meantBy } from './known-words.ts'
import type { Row } from './store.ts'
import { isNumber, nameKey, negative, words } from './words.ts'

/** So near in meaning, with every name and number the same, that it is one question. */
const SAME_QUESTION = 0.93

const dot = (a: Int8Array, b: Int8Array): number => {
  let sum = 0
  let aa = 0
  let bb = 0
  for (let i = 0; i < a.length; i++) {
    sum += a[i]! * b[i]!
    aa += a[i]! * a[i]!
    bb += b[i]! * b[i]!
  }
  return sum / (Math.sqrt(aa * bb) || 1)
}

/** What the question is about, with misheard words put right. */
export const topics = (core: Core, text: string) =>
  askedWords(joinWords(core, words(text)).map((word) => meantBy(core, word)[0] ?? word))

/** The same question in other words: every name and number the same, the same kind of answer wanted. */
export function sameQuestion(core: Core, a: string, b: string, close: number): boolean {
  if (nameKey(a) === nameKey(b)) {
    return true
  }
  const [one, two] = [topics(core, a), topics(core, b)]
  if (
    one.length === 0 ||
    two.length === 0 ||
    negative(a) !== negative(b) ||
    wantOf(a) !== wantOf(b)
  ) {
    return false
  }
  const lacks = (from: typeof one, other: typeof two) =>
    from.filter((x) => !other.some((y) => y.word === x.word || y.also.includes(x.word)))
  const left = [...lacks(one, two), ...lacks(two, one)]
  if (left.length === 0) {
    return true
  }
  const names = left.some(
    (x) => isNumber(x.word) || core.spelling.has(x.word) || !plain(core, x.word)
  )
  return !names && left.length <= 2 && close >= SAME_QUESTION
}

const plain = (core: Core, root: string): boolean =>
  (core.store.get(
    'select doc from doc_vocab where term>=?1 and term<?1 || char(1114111) limit 1',
    root
  )?.doc ?? 0) > 0

/** Few hundred questions a year, so all are compared. */
export function like(core: Core, q: string, vector: Vector): Row | null {
  const key = nameKey(q)
  let best: { row: Row; close: number } | null = null
  for (const row of core.store.all("select * from question where state<>'dropped'")) {
    if (row.key === key) {
      return row
    }
    const close =
      vector && row.v && row.model === MODEL_NAME
        ? dot(vector, new Int8Array(row.v.buffer, row.v.byteOffset, row.v.byteLength))
        : 0
    const same = (JSON.parse(row.wordings) as string[]).some((one) =>
      sameQuestion(core, one, q, close)
    )
    if (same && (!best || close > best.close)) {
      best = { row, close }
    }
  }
  return best?.row ?? null
}
