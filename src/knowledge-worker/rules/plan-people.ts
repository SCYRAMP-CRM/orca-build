import type { Entry } from '../types.ts'
import { type Book, nice, personName, str } from './book.ts'
import { type Draft, keyOf, pillarKey, ROOT } from './draft.ts'

const CONTACT_GROUPS: Record<string, string> = {
  client: 'Clients',
  lead: 'Contacts marked as lead',
  vendor: 'Vendors',
  partner: 'Partners',
  '': 'Other contacts'
}
const plural = (type: string): string => (/s$/i.test(type) ? nice(type) : `${nice(type)}s`)

export function people(book: Book, draft: Draft): void {
  const top = draft.node({ key: 'top:people', name: 'People', kind: 'group', parent: ROOT }).key
  const team = draft.node({ key: 'people:team', name: 'Team', kind: 'group', parent: top }).key
  for (const user of book.all('users')) {
    if (!['client', 'vendor', 'agent'].includes(str(user, 'user_type'))) {
      draft.node({ key: keyOf(user), name: nice(personName(user)), kind: 'person', parent: team })
    }
  }
  for (const place of book.all('service_pillar_people')) {
    const service = String(place.record.service_id)
    const pillar = pillarKey(service, str(place, 'pillar'))
    draft.relate(
      `crm:users:${String(place.record.user_id)}`,
      draft.has(pillar) ? pillar : `crm:services:${service}`,
      'works on'
    )
  }
  const served = new Map(
    book
      .all('service_clients')
      .map((client) => [client.record.contact_id, client.record.service_id])
  )
  const typed = new Map<string, number>()
  for (const contact of book.all('contacts')) {
    const type = str(contact, 'type').toLowerCase()
    typed.set(type, (typed.get(type) ?? 0) + 1)
  }
  const kinds = [...typed]
    .filter(([type, count]) => type && count > 2)
    .sort((a, b) => b[1] - a[1])
    .map(([type]) => type)
  for (const type of [...kinds, '']) {
    const name = str(
      book.all('contacts').find((contact) => str(contact, 'type').toLowerCase() === type),
      'type'
    )
    draft.node({
      key: `people:${type || 'other'}`,
      name: CONTACT_GROUPS[type] ?? plural(name),
      kind: 'group',
      parent: top
    })
  }
  for (const contact of book.all('contacts')) {
    if (contact.record.merged_into_id) {
      continue
    }
    // A kind that only one or two have gets no branch of its own.
    const type =
      (typed.get(str(contact, 'type').toLowerCase()) ?? 0) > 2 ? str(contact, 'type') : ''
    const group = draft.node({
      key: `people:${type.toLowerCase() || 'other'}`,
      name: CONTACT_GROUPS[type.toLowerCase()] ?? plural(type),
      kind: 'group',
      parent: top
    }).key
    const service = str(book.get('services', served.get(contact.id)), 'name')
    const where = [service && `${service} client`, str(contact, 'city')].filter(Boolean).join(', ')
    draft.crmLink(group, 'crm', contact, personName(contact), where, contact.changed ?? '')
  }
  for (const vendor of book.all('vendors')) {
    const group = draft.node({
      key: 'people:vendor',
      name: 'Vendors',
      kind: 'group',
      parent: top
    }).key
    draft.crmLink(
      group,
      'crm',
      vendor,
      str(vendor, 'company_name'),
      str(vendor, 'vendor_type'),
      vendor.changed ?? ''
    )
  }
}

const LEADS: [string, string][] = [
  ['new', 'New'],
  ['attended', 'Attended'],
  ['success', 'Won'],
  ['failure', 'Lost'],
  ['irrelevant', 'Not for us']
]

/** Leads stay records: each hangs on the node of its status, and what they come to is counted. */
export function leads(book: Book, draft: Draft): void {
  const all = book.all('leads')
  if (all.length === 0) {
    return
  }
  const top = draft.node({ key: 'top:leads', name: 'Leads', kind: 'group', parent: ROOT }).key
  const known = new Map(LEADS)
  for (const [status, name] of LEADS) {
    if (all.some((lead) => str(lead, 'status') === status)) {
      draft.node({ key: `leads:${status}`, name, kind: 'group', parent: top })
    }
  }
  for (const lead of all) {
    const status = str(lead, 'status')
    const node = known.has(status) ? `leads:${status}` : top
    const customer = personName(book.get('contacts', lead.record.customer_id))
    const service = str(book.get('services', lead.record.service_id), 'name')
    const sub = [service, str(lead, 'hot_warm_cold')].filter(Boolean).join(' · ')
    draft.crmLink(
      node,
      'crm',
      lead,
      str(lead, 'name') || customer || 'Lead',
      sub,
      str(lead, 'lead_date') || (lead.changed ?? '')
    )
  }
  draft.plan.figures.push({
    key: 'figure:leads:month',
    name: 'Leads this month',
    parent: top,
    question: 'Leads this month',
    query: { type: 'leads', sum: null, where: {}, by: 'status' }
  })
}

export function companies(book: Book, draft: Draft): void {
  const all = book.all('companies')
  if (all.length === 0) {
    return
  }
  const top = draft.node({
    key: 'top:companies',
    name: 'Companies',
    kind: 'group',
    parent: ROOT
  }).key
  for (const company of all) {
    const key = draft.node({
      key: keyOf(company),
      name: str(company, 'name'),
      kind: 'thing',
      parent: top,
      note: str(company, 'description')
    }).key
    const head = personName(book.get('users', company.record.company_head_id))
    const where = [str(company, 'city'), str(company, 'state')].filter(Boolean).join(', ')
    if (head || where) {
      draft.fact(
        key,
        'head',
        [head && `Headed by ${head}.`, where && `In ${where}.`].filter(Boolean).join(' '),
        company
      )
    }
    for (const department of departmentsOf(book, company.id)) {
      draft.crmLink(key, 'crm', department, str(department, 'name'), 'department', '')
    }
  }
}

function departmentsOf(book: Book, company: string): Entry[] {
  const branches = new Set(
    book
      .all('branches')
      .filter((branch) => branch.record.company_id === company)
      .map((branch) => branch.id)
  )
  return book
    .all('departments')
    .filter((department) => branches.has(String(department.record.branch_id)))
}
