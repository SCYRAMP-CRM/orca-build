import type { KnowledgeFigures } from '../shared/knowledge/knowledge-types.ts'
import type { Core } from './core.ts'
import { badRequest } from './fault.ts'
import { iso, type Row } from './store.ts'
import { content, words } from './words.ts'

export type Span = { from: string; to: string; label: string }
export type FiguresQuery = {
  type: string
  sum?: string | null
  where?: Record<string, unknown>
  by?: string | null
  /** Set by the engine only. */
  span?: Span | null
  text?: string[]
  nodes?: number[]
}

const FIELD = /^[a-z][a-z0-9_]{0,60}$/
/** Fields kept in their own column, so a sum reads an index and not every record. */
const COLUMNS: Record<string, string> = { amount: 'cents', currency: 'unit', occurred_on: 'day' }
const FLOW_TYPES = new Set(['transactions'])
const SHOWN = 20

const pathTo = (type: string, field: string): string => {
  if (!FIELD.test(field)) {
    throw badRequest('Unknown field.')
  }
  if (type === 'transactions' && field === 'kind') {
    return 'e.flow'
  }
  return type === 'transactions' && COLUMNS[field]
    ? `e.${COLUMNS[field]}`
    : `json_extract(e.json, '$.${field}')`
}

/** Counts and adds in the database, never by a model. Money stays in hundredths until the last step. */
export function run(core: Core, query: FiguresQuery, title: string): KnowledgeFigures {
  if (!FIELD.test(query.type)) {
    throw badRequest('Unknown type of record.')
  }
  const where = ['e.type=?', 'e.off=0', 'e.gone=0']
  const args: (string | number)[] = [query.type]
  if (query.span) {
    where.push('e.day between ? and ?')
    args.push(query.span.from, query.span.to)
  }
  for (const [field, value] of Object.entries(query.where ?? {})) {
    const at = pathTo(query.type, field)
    if (value && typeof value === 'object') {
      const range = value as { from?: string | number; to?: string | number }
      if (range.from !== undefined) {
        where.push(`${at} >= ?`)
        args.push(range.from)
      }
      if (range.to !== undefined) {
        where.push(`${at} <= ?`)
        args.push(range.to)
      }
    } else {
      where.push(`${at} is ?`)
      args.push(value as string)
    }
  }
  for (const word of query.text ?? []) {
    where.push("(e.title like ? escape '!' or e.text like ? escape '!')")
    const like = `%${word.replace(/[!%_]/g, '!$&')}%`
    args.push(like, like)
  }
  if (query.nodes) {
    where.push(
      "e.rid in (select ref_id from attach where ref_kind='crm' and ref_type=e.type and state='linked' and until_n is null and node in (select value from json_each(?)))"
    )
    args.push(JSON.stringify(query.nodes))
  }
  const cents = query.sum ? `sum(${sumOf(query.type, query.sum)})` : 'null'
  const split = [
    ...(query.by ? [`${pathTo(query.type, query.by)}`] : []),
    ...(FLOW_TYPES.has(query.type) && query.by !== 'kind' && query.sum ? ['e.flow'] : []),
    ...(query.sum ? ['e.unit'] : [])
  ]
  const names = split.map((part, i) => `${part} k${i}`).join(', ')
  const group = split.length > 0 ? `group by ${split.map((_, i) => i + 1).join(',')}` : ''
  const from = `from entry e where ${where.join(' and ')}`
  const rows = core.store.all(
    `select ${names ? `${names}, ` : ''}${cents} total, count(*) c ${from} ${group} order by c desc limit 200`,
    ...args
  )
  return {
    title,
    rows: rows.map((row) => toLine(query, split, row)),
    records: core.store
      .all(
        `select e.type, e.rid, e.title, e.day, e.cents, e.unit, e.flow ${from} order by e.day desc, e.id desc limit ${SHOWN}`,
        ...args
      )
      .map(toRecord),
    asOf: asOf(core),
    changedSince: null
  }
}

const sumOf = (type: string, field: string): string =>
  type === 'transactions' && field === 'amount'
    ? 'e.cents'
    : `cast(round(${pathTo(type, field)} * 100) as integer)`

const FLOW_NAMES: Record<string, string> = { in: 'Received', out: 'Paid' }

function toLine(query: FiguresQuery, split: string[], row: Row) {
  const named = split
    .map((part, i) => (part === 'e.unit' ? null : row[`k${i}`]))
    .filter((value) => value !== null && value !== undefined)
    .map((value) => FLOW_NAMES[String(value)] ?? String(value))
  const unit = query.sum ? row[`k${split.indexOf('e.unit')}`] : null
  return {
    label: named.join(', ') || (query.sum ? 'Total' : 'Count'),
    value: query.sum ? (row.total ?? 0) / 100 : row.c,
    unit: unit ?? null,
    count: row.c
  }
}

function toRecord(row: Row) {
  const money = row.cents === null ? null : `${row.unit} ${(row.cents / 100).toFixed(2)}`
  return {
    id: `${row.type}:${row.rid}`,
    node: '',
    section: 'crm' as const,
    title: row.title,
    sub: [FLOW_NAMES[row.flow] ?? row.flow, money].filter(Boolean).join(' · ') || null,
    at: row.day,
    ref: { kind: 'crm' as const, type: row.type, id: row.rid },
    state: 'linked' as const,
    sure: 1
  }
}

/** The figures are as good as the last refresh of the copy, so every answer carries its time. */
export const asOf = (core: Core): string =>
  iso(core.store.get("select last_run from source_state where source='crm'")?.last_run ?? 0)

const TYPE_WORDS: Record<string, string> = {
  transaction: 'transactions',
  transactions: 'transactions',
  payment: 'transactions',
  payments: 'transactions',
  income: 'transactions',
  expense: 'transactions',
  expenses: 'transactions',
  spent: 'transactions',
  spend: 'transactions',
  paid: 'transactions',
  received: 'transactions',
  earned: 'transactions',
  invoice: 'invoices',
  invoices: 'invoices',
  lead: 'leads',
  leads: 'leads',
  contact: 'contacts',
  contacts: 'contacts',
  company: 'companies',
  companies: 'companies',
  project: 'projects',
  projects: 'projects',
  task: 'tasks',
  tasks: 'tasks'
}
const OUT = new Set(['expense', 'expenses', 'spent', 'spend', 'paid'])
const IN = new Set(['income', 'received', 'earned'])
const COUNTING = /\b(how many|how much|total|sum|count|number of|kitna|kitne|kitni)\b/i
const MONEY = /\b(how much|total|sum|amount|worth|kitna)\b/i
const FILLER = new Set(
  'many much total sum count number amount money worth all list new made did done got get entries entry records record crm kitna kitne kitni'.split(
    ' '
  )
)
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')

export type FiguresAsk = { query: FiguresQuery; title: string; rest: string[] }

/** "transactions this month" by rules: a type, a time, and what is left over as a filter. */
export function read(q: string, today = new Date()): FiguresAsk | null {
  const all = words(q)
  const named = all.find((word) => Object.hasOwn(TYPE_WORDS, word))
  if (!named) {
    return null
  }
  const type = TYPE_WORDS[named]!
  const { span, used } = readSpan(all, today)
  if (!span && !COUNTING.test(q)) {
    return null
  }
  const flow = all.some((word) => OUT.has(word))
    ? 'out'
    : all.some((word) => IN.has(word))
      ? 'in'
      : null
  const money = type === 'transactions' || (type === 'invoices' && MONEY.test(q))
  const sum = money && !/\b(how many|count|number of)\b/i.test(q) ? 'amount' : null
  const rest = content(q).filter(
    (word) => !Object.hasOwn(TYPE_WORDS, word) && !used.has(word) && !FILLER.has(word)
  )
  const name = flow ? `${type}, ${FLOW_NAMES[flow]!.toLowerCase()}` : type
  return {
    query: { type, sum, span, where: flow && type === 'transactions' ? { kind: flow } : {} },
    title: [name[0]!.toUpperCase() + name.slice(1), span?.label].filter(Boolean).join(', '),
    rest
  }
}

const day = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export function readSpan(all: string[], today: Date): { span: Span | null; used: Set<string> } {
  const text = ` ${all.join(' ')} `
  const year = today.getFullYear()
  const month = today.getMonth()
  const make = (from: Date, to: Date, label: string, used: string) => ({
    span: { from: day(from), to: day(to), label },
    used: new Set(used.split(' '))
  })
  const monthSpan = (y: number, m: number, used: string) => {
    const from = new Date(y, m, 1)
    const label = from.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
    return make(from, new Date(y, m + 1, 0), label, used)
  }
  if (/ (this|is) (month|mahine) /.test(text)) {
    return monthSpan(year, month, 'this is month mahine')
  }
  if (/ (last|previous|pichle) (month|mahine) /.test(text)) {
    return monthSpan(year, month - 1, 'last previous month pichle mahine')
  }
  if (/ (today|aaj) /.test(text)) {
    return make(today, today, day(today), 'today aaj')
  }
  if (/ yesterday /.test(text)) {
    const before = new Date(year, month, today.getDate() - 1)
    return make(before, before, day(before), 'yesterday')
  }
  const week = / (this|last) week /.exec(text)
  if (week) {
    const monday = today.getDate() - ((today.getDay() + 6) % 7) - (week[1] === 'last' ? 7 : 0)
    const from = new Date(year, month, monday)
    return make(from, new Date(year, month, monday + 6), `week of ${day(from)}`, 'this last week')
  }
  const financial = / (this|last) financial year /.exec(text)
  if (financial) {
    const start = (month < 3 ? year - 1 : year) - (financial[1] === 'last' ? 1 : 0)
    const label = `financial year ${start}-${String(start + 1).slice(2)}`
    return make(
      new Date(start, 3, 1),
      new Date(start + 1, 2, 31),
      label,
      'this last financial year'
    )
  }
  const named = all.find(
    (word) => word.length >= 3 && MONTHS.includes(word.slice(0, 3)) && isMonth(word)
  )
  const given = all.find((word) => /^(19|20)\d\d$/.test(word))
  if (named) {
    const m = MONTHS.indexOf(named.slice(0, 3))
    const y = given ? Number(given) : m > month ? year - 1 : year
    return monthSpan(y, m, [named, given].filter(Boolean).join(' '))
  }
  const relative = / (this|last) year /.exec(text)
  if (relative || given) {
    const y = given ? Number(given) : relative![1] === 'last' ? year - 1 : year
    return make(new Date(y, 0, 1), new Date(y, 11, 31), String(y), `this last year ${given ?? ''}`)
  }
  return { span: null, used: new Set() }
}

const isMonth = (word: string): boolean =>
  /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)$/.test(
    word
  )
