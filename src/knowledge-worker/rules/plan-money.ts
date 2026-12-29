import type { Entry } from '../types.ts'
import { type Book, nice, niceDay, personName, rupees, str } from './book.ts'
import { type Draft, ROOT } from './draft.ts'

/** Money entries stay records: they hang on a node as links, and every sum is a saved question the engine counts from the copy. */
export function planMoney(book: Book, draft: Draft): void {
  const transactions = book.all('transactions')
  const invoices = [...book.all('invoices'), ...book.all('invoice_builders')]
  if (transactions.length + invoices.length + book.all('ledger_entries').length === 0) {
    return
  }
  const top = draft.node({ key: 'top:money', name: 'Money', kind: 'group', parent: ROOT }).key
  const under = (key: string, name: string): string =>
    draft.node({ key, name, kind: 'group', parent: top }).key

  const inLedger = new Set<unknown>()
  for (const entry of transactions) {
    inLedger.add(entry.record.ledger_entry_id)
    const node =
      str(entry, 'kind') === 'in' ? under('money:in', 'Money in') : under('money:out', 'Money out')
    moneyLink(book, draft, node, entry, str(entry, 'occurred_on'))
    for (const place of [`crm:projects:${String(entry.record.project_id)}`]) {
      if (draft.has(place)) {
        moneyLink(book, draft, place, entry, str(entry, 'occurred_on'))
      }
    }
  }
  for (const entry of book.all('ledger_entries')) {
    if (!inLedger.has(entry.id)) {
      const node =
        str(entry, 'type') === 'credit'
          ? under('money:in', 'Money in')
          : under('money:out', 'Money out')
      moneyLink(book, draft, node, entry, str(entry, 'date'))
    }
  }
  for (const invoice of invoices) {
    const number = str(invoice, 'invoice_number') || str(invoice, 'invoice_no')
    const title = [
      number && `Invoice ${number}`,
      str(invoice, 'receiver_name') || str(invoice, 'name') || str(invoice, 'subject')
    ]
      .filter(Boolean)
      .join(', ')
    const date = str(invoice, 'invoice_date')
    const sub = [rupees(str(invoice, 'total') || str(invoice, 'amount')), str(invoice, 'status')]
      .filter(Boolean)
      .join(' · ')
    draft.crmLink(
      under('money:invoices', 'Invoices'),
      'crm',
      invoice,
      title || 'Invoice',
      sub,
      date || (invoice.changed ?? '')
    )
    const project = `crm:projects:${String(invoice.record.project_id)}`
    if (draft.has(project)) {
      draft.crmLink(
        project,
        'crm',
        invoice,
        title || 'Invoice',
        sub,
        date || (invoice.changed ?? '')
      )
    }
  }
  for (const regular of book.all('recurring_transactions')) {
    const sub = [rupees(str(regular, 'amount')), str(regular, 'frequency'), str(regular, 'kind')]
      .filter(Boolean)
      .join(' · ')
    draft.crmLink(
      under('money:regular', 'Regular payments'),
      'crm',
      regular,
      str(regular, 'description') || str(regular, 'counterparty') || 'Regular payment',
      sub,
      str(regular, 'occurred_on')
    )
  }
  for (const statement of book.all('bank_statements')) {
    const company = str(book.get('companies', statement.record.company_id), 'name')
    const months = [niceDay(str(statement, 'period_from')), niceDay(str(statement, 'period_to'))]
      .filter(Boolean)
      .join(' to ')
    draft.crmLink(
      under('money:statements', 'Bank statements'),
      'documents',
      statement,
      str(statement, 'label') || company || 'Bank statement',
      [company, months].filter(Boolean).join(' · '),
      str(statement, 'period_to')
    )
  }
  if (transactions.length > 0) {
    figures(book, draft)
  }
}

function moneyLink(book: Book, draft: Draft, node: string, entry: Entry, date: string): void {
  const other =
    str(entry, 'counterparty') ||
    personName(
      book.get(
        'contacts',
        entry.record.kind === 'in' ? entry.record.from_contact_id : entry.record.to_contact_id
      )
    )
  const title =
    str(entry, 'description') ||
    str(entry, 'narration') ||
    other ||
    nice(str(entry, 'main_category')) ||
    'Entry'
  const sub = [rupees(str(entry, 'amount')), title === other ? '' : other]
    .filter(Boolean)
    .join(' · ')
  draft.crmLink(node, 'crm', entry, title, sub, date)
}

/** Questions that are counted again whenever they are opened. */
function figures(book: Book, draft: Draft): void {
  const names = { in: 'Money in', out: 'Money out' } as const
  for (const kind of ['in', 'out'] as const) {
    if (!draft.has(`money:${kind}`)) {
      continue
    }
    const query = { type: 'transactions', sum: 'amount', where: { kind } }
    draft.plan.figures.push({
      key: `figure:${kind}:month`,
      name: `${names[kind]} this month`,
      parent: 'top:money',
      question: `${names[kind]} this month`,
      query: { ...query, by: null }
    })
    if (
      book
        .all('transactions')
        .some((entry) => entry.record.kind === kind && entry.record.service_id)
    ) {
      draft.plan.figures.push({
        key: `figure:${kind}:service`,
        name: `${names[kind]}, by service`,
        parent: 'top:money',
        question: `${names[kind]} for each service`,
        query: { ...query, by: 'service_id' }
      })
    }
  }
}
