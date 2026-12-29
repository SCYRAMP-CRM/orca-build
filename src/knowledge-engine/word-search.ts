import type { Core } from './core.ts'
import { numberForms } from './words.ts'

type Allowed = (node: number | null) => boolean
type Hit = { id: number; score: number; guessed: boolean }
type Term = { forms: string[]; count: number; guessed: boolean }

/** Rows looked at for each way of matching; what is left out is as good as what is in. */
const IN_NAMES = 250
const IN_ALL = 300
const IN_ONE = 120
/** A word in more texts than this says little and costs the most, so it is only used with others. */
const COMMON = 20_000
const LOOKED_AT = 4000

const quote = (word: string): string => `"${word.replace(/"/g, '""')}"`
const either = (forms: string[], tail = ''): string =>
  `(${forms.map((form) => quote(form) + tail).join(' OR ')})`

/** A word no text has is replaced by the known words it may have meant. */
function termOf(core: Core, word: string): Term {
  const forms = numberForms(word)
  const count = countOf(core, forms)
  if (count > 0) {
    return { forms, count, guessed: false }
  }
  const near = core.spelling.near(word)
  return near.length > 0
    ? { forms: near, count: countOf(core, near), guessed: true }
    : { forms, count: 0, guessed: false }
}

function countOf(core: Core, forms: string[]): number {
  let count = 0
  for (const form of forms) {
    count += core.store.get('select doc from doc_vocab where term=?', form)?.doc ?? 0
  }
  return count
}

type Rows = { id: number; node: number | null; private: number; title: string; body: string }[]

/** Reads on until enough are allowed, so what is hidden never shortens the answer. */
function matching(core: Core, query: string, want: number, allowed: Allowed): Rows {
  const owner = allowed(null)
  const out: Rows = []
  for (let from = 0, size = want; ; from += size, size *= 4) {
    const rows = core.store.all(
      `select d.id, d.node, d.private, d.title, substr(d.body, 1, ${LOOKED_AT}) body
       from doc_words w join doc d on d.id=w.rowid where doc_words match ? limit ? offset ?`,
      query,
      size,
      from
    ) as Rows
    for (const row of rows) {
      if (allowed(row.node) && (row.private === 0 || owner)) {
        out.push(row)
        if (out.length === want) {
          return out
        }
      }
    }
    if (rows.length < size) {
      return out
    }
  }
}

/** While typing: names first, the last word unfinished. The rest of the text only when names are few. */
export function typed(core: Core, words: string[], enough: number, allowed: Allowed): Hit[] {
  const all = words.map((word, i) => either(numberForms(word), i === words.length - 1 ? '*' : ''))
  const query = all.join(' AND ')
  const rows = matching(core, `{title} : (${query})`, IN_NAMES, allowed)
  if (rows.length < enough) {
    rows.push(...matching(core, query, enough * 2, allowed))
  }
  if (rows.length === 0) {
    return sentence(core, words, allowed)
  }
  const text = words.join(' ')
  return best(rows, (row) => {
    const title = row.title.toLowerCase()
    const at = title.indexOf(text)
    const place = at === 0 ? 3 : at > 0 && title[at - 1] === ' ' ? 2 : at > 0 ? 1.5 : 1
    return title === '' ? 0.5 : place + 1 / (4 + title.length)
  })
}

/** All words together, then the rare ones alone; ranked by how rare the words found are. */
export function sentence(core: Core, words: string[], allowed: Allowed): Hit[] {
  const terms = [...new Set(words)].map((word) => termOf(core, word)).filter((one) => one.count > 0)
  if (terms.length === 0) {
    return []
  }
  const every = terms.map((term) => either(term.forms)).join(' AND ')
  const rows = matching(core, `{title} : (${every})`, IN_NAMES, allowed)
  rows.push(...matching(core, every, IN_ALL, allowed))
  if (terms.length > 1) {
    const rare = terms.sort((a, b) => a.count - b.count).slice(0, 5)
    for (const term of rare.filter((one, i) => i === 0 || one.count < COMMON)) {
      rows.push(...matching(core, either(term.forms), IN_ONE, allowed))
    }
  }
  const total = core.store.get('select max(id) m from doc')?.m ?? 1
  const weights = terms.map((term) => Math.log(1 + total / (1 + term.count)))
  const guessed = terms.every((term) => term.guessed)
  return best(rows, (row) => {
    const title = row.title.toLowerCase()
    const body = row.body.toLowerCase()
    let score = 0
    terms.forEach((term, i) => {
      if (term.forms.some((form) => title.includes(form))) {
        score += weights[i]! * 2
      } else if (term.forms.some((form) => body.includes(form))) {
        score += weights[i]!
      }
    })
    return score / (1 + Math.log10(10 + title.length + body.length) / 10)
  }).map((hit) => ({ ...hit, guessed }))
}

function best(rows: Rows, score: (row: Rows[number]) => number): Hit[] {
  const out = new Map<number, Hit>()
  for (const row of rows) {
    if (!out.has(row.id)) {
      out.set(row.id, { id: row.id, score: score(row), guessed: false })
    }
  }
  return [...out.values()].sort((a, b) => b.score - a.score || a.id - b.id)
}
