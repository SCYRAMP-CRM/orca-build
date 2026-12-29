import type { KnowledgeLookup } from '../shared/knowledge/knowledge-types.ts'
import type { Core } from './core.ts'
import { read, run } from './figures.ts'
import { asOfWords, spoken } from './speak.ts'

/** Words that change what is counted in a way the records cannot be asked for yet. */
const NOT_COUNTED =
  /\b(more|less|than|most|least|highest|lowest|biggest|smallest|average|profit|loss|lose|lost|won|win|paid|unpaid|overdue|pending|open|closed|done|late|new|from|difference|balance|due|convert(ed)?|cancel(led)?|zyada|kam|why|who)\b/i

/** The engine's own sums, and only if every word of the question was used in them. */
export function sums(core: Core, q: string): KnowledgeLookup | null {
  const said = q
    .replace(/\bpay\b/gi, 'paid')
    .replace(/\breceive\b|\bmoney came in\b/gi, 'received')
    .replace(/\bearn\b/gi, 'earned')
    .replace(/\bkharcha\b/gi, 'expense')
    .replace(/\b(hua|hui|hue|tha|thi|during)\b/gi, ' ')
  const asked = read(said)
  if (!asked || !core.store.get('select 1 from entry where type=? limit 1', asked.query.type)) {
    return null
  }
  const flow = asked.query.type === 'transactions'
  if (NOT_COUNTED.test(flow ? q.replace(/\b(paid|spent)\b/gi, '') : q)) {
    return null
  }
  const title = `${asked.title}${asked.rest.length > 0 ? ` with "${asked.rest.join(' ')}"` : ''}`
  const figures = run(core, { ...asked.query, text: asked.rest }, title)
  if (!figures.rows.some((row) => row.count > 0) || asked.rest.length > 2) {
    return null
  }
  const [row] = figures.rows
  const text =
    figures.rows.length === 1
      ? `${figures.title}: ${row!.unit ? `Rs ${row!.value.toLocaleString('en-IN')}` : row!.value}.`
      : `${figures.title}. ${figures.rows.map((one) => `${one.label}: ${one.unit ? 'Rs ' : ''}${one.value.toLocaleString('en-IN')}`).join('. ')}.`
  return {
    verdict: 'sure',
    text,
    say: `${spoken(text)} ${asOfWords(figures.asOf)}`,
    used: [],
    about: null,
    asOf: figures.asOf,
    figures
  }
}
