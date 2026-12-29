import type { Entry, Plan } from '../types.ts'
import { Book, nice, personName, sameName, str } from './book.ts'
import { Draft, keyOf, pillarKey, ROOT } from './draft.ts'
import { planMoney } from './plan-money.ts'
import { companies, leads, people } from './plan-people.ts'
import { planProjects, type Spots } from './plan-projects.ts'
import { simplify } from './simplify.ts'
import { type Placed, planWork } from './plan-work.ts'

/** Records to nodes, facts and links. No model, and the same records always give the same plan. */
export type PlanSettings = {
  rootName: string
  /** What the owner said the tree starts from: a name and the name it stands under. What no record has is made. */
  start: [name: string, under: string][]
  /** In which part of a service its projects are done. */
  projectsIn?: [service: string, part: string][]
}
/** What earlier nights decided and the records do not say. */
export type Memory = { placed: Placed; spots: Spots }
const NOTHING: Memory = { placed: () => null, spots: () => null }

/** Records to nodes, facts and links. No model, and the same records always give the same plan. */
export function makePlan(
  entries: Entry[],
  { rootName, start, projectsIn = [] }: PlanSettings,
  memory: Memory = NOTHING
): Plan {
  const book = new Book(entries)
  const draft = new Draft()
  draft.node({ key: ROOT, name: rootName, kind: 'thing', parent: null })
  draft.node({ key: 'top:services', name: 'Services', kind: 'group', parent: ROOT })
  products(book, draft)
  services(book, draft)
  ownersStart(draft, start)
  planProjects(book, draft, memory.spots, projectsIn)
  people(book, draft)
  leads(book, draft)
  companies(book, draft)
  planMoney(book, draft)
  planWork(book, draft, memory.placed)
  ownRecords(book, draft)
  simplify(draft.plan)
  return draft.plan
}

const THINGS = ['crm:services:', 'crm:codebases:', 'start:']

function ownersStart(draft: Draft, start: PlanSettings['start']): void {
  for (const [name, under] of start) {
    const parent = draft.named(under, THINGS)?.key
    if (!parent) {
      continue
    }
    const known = draft.named(name, THINGS)
    if (known) {
      const before = known.parent
      draft.move(known.key, parent)
      if (before && before !== known.parent) {
        draft.relate(known.key, before, 'also')
      }
    } else {
      draft.node({ key: `start:${name.toLowerCase()}`, name, kind: 'thing', parent })
    }
  }
}

function services(book: Book, draft: Draft): void {
  const top = draft.node({ key: 'top:services', name: 'Services', kind: 'group', parent: ROOT }).key
  for (const service of book.all('services')) {
    const product = draft.named(str(service, 'name'), ['crm:codebases:'])
    if (product) {
      draft.alias(keyOf(service), product.key)
    }
    const key = draft.node({
      key: keyOf(service),
      name: str(service, 'name'),
      kind: 'thing',
      parent: top,
      note: str(service, 'description')
    }).key
    const lead = personName(book.get('users', service.record.lead_user_id))
    if (lead) {
      draft.fact(key, 'lead', `Led by ${lead}.`, service)
    }
    if (str(service, 'duration')) {
      draft.fact(key, 'duration', `Usually takes ${str(service, 'duration')}.`, service)
    }
  }
  const named: [string, string, string][] = [
    ['service_pillar_people', 'service_id', 'pillar'],
    ['service_teams', 'service_id', 'pillar'],
    ['knowledge_bank_groups', 'service_id', 'pillar'],
    ['knowledge_bank_entries', 'service_id', 'pillar'],
    ['wiki_pages', 'service_id', 'pillar']
  ]
  for (const [type, serviceField, field] of named) {
    for (const entry of book.all(type)) {
      const service = book.get('services', entry.record[serviceField])
      const pillar = str(entry, field)
      if (service && pillar && !sameName(pillar, str(service, 'name'))) {
        const parts = draft.node({
          key: `parts:${service.id}`,
          name: 'Who does what',
          kind: 'group',
          parent: keyOf(service)
        }).key
        draft.node({
          key: pillarKey(service.id, pillar),
          name: nice(pillar),
          kind: 'thing',
          parent: parts
        })
      }
    }
  }
}

function products(book: Book, draft: Draft): void {
  const top = draft.node({ key: 'top:product', name: 'Product', kind: 'group', parent: ROOT }).key
  for (const code of book.all('codebases')) {
    const key = draft.node({
      key: keyOf(code),
      name: str(code, 'name'),
      kind: 'thing',
      parent: top,
      note: str(code, 'description')
    }).key
    if (str(code, 'stack')) {
      draft.fact(key, 'stack', `Built with ${str(code, 'stack')}.`, code)
    }
    const services = [
      code.record.service_id,
      ...((code.record.service_ids as unknown[] | null) ?? [])
    ]
    for (const id of new Set(services)) {
      const service = book.get('services', id)
      if (service) {
        draft.relate(key, keyOf(service), 'used by')
      }
    }
  }
  const campaigns = book.all('marketing_projects')
  if (campaigns.length > 0) {
    const marketing = draft.node({
      key: 'top:marketing',
      name: 'Marketing',
      kind: 'group',
      parent: ROOT
    }).key
    for (const campaign of campaigns) {
      draft.node({
        key: keyOf(campaign),
        name: str(campaign, 'name'),
        kind: 'thing',
        parent: marketing,
        note: str(campaign, 'description')
      })
    }
  }
}

/** Every node made from a record carries that record, so it opens from the node and later records that name it find their way. */
function ownRecords(book: Book, draft: Draft): void {
  const names = new Map(draft.plan.nodes.map((node) => [node.key, node.name]))
  const pairs = [
    ...draft.plan.nodes.map((node): [string, string] => [node.key, node.key]),
    ...draft.plan.aliases
  ]
  for (const [record, node] of pairs) {
    const [, type, id] = /^crm:([a-z_]+):(.+)$/.exec(record) ?? []
    const entry = type && book.get(type, id)
    if (entry && type !== 'sop_nodes') {
      draft.crmLink(
        node,
        'crm',
        entry,
        names.get(node) ?? '',
        `The record in the CRM, ${KIND_OF[type] ?? nice(type).toLowerCase()}`,
        entry.changed ?? ''
      )
    }
  }
}

const KIND_OF: Record<string, string> = {
  services: 'service',
  codebases: 'program',
  projects: 'project',
  users: 'user',
  companies: 'company',
  sops: 'way of working',
  marketing_projects: 'marketing'
}
