import type { Entry } from '../types.ts'
import { areaOf } from './areas.ts'
import { type Book, nice, niceDay, personName, str } from './book.ts'
import { type Draft, keyOf, ROOT, tidyNote } from './draft.ts'

/** Where a project stood when the tree was last brought up to date: its stage and the node it was put under. */
export type Spots = (projectKey: string) => { stage: string; parent: string } | null

type Stage = { id: string; name: string }
const STAGES: Record<string, Stage> = {
  working: { id: 'working', name: 'Working on now' },
  'working active': { id: 'working', name: 'Working on now' },
  active: { id: 'active', name: 'Active' },
  pitch: { id: 'possible', name: 'Possible projects' },
  'pre-appointment': { id: 'possible', name: 'Possible projects' },
  completed: { id: 'completed', name: 'Completed' },
  inactive: { id: 'inactive', name: 'Not active' },
  cancelled: { id: 'cancelled', name: 'Cancelled' }
}
const ORDER = ['working', 'active', 'possible', 'completed', 'inactive', 'cancelled']
/** Up to this many stand together; more are split, by area where the name tells it and else by the alphabet. */
const TOGETHER = 14
const AN_AREA = 4

/** `inside`: the part of a service in which its projects are done, by the names of both. */
export function planProjects(
  book: Book,
  draft: Draft,
  spots: Spots,
  inside: [service: string, part: string][]
): void {
  const parts = new Map(
    inside.map(([service, part]) => [
      draft.named(service, ['crm:services:'])?.key,
      draft.named(part, ['start:', 'pillar:'])?.key
    ])
  )
  const members = new Map<unknown, unknown>(
    book
      .all('project_group_members')
      .map((member) => [member.record.project_id, member.record.group_id])
  )
  const services = new Map<unknown, unknown>(
    book.all('project_services').map((link) => [link.record.project_id, link.record.service_id])
  )
  const lots = new Map<string, { stage: Stage; under: string; projects: Entry[] }>()
  for (const project of book.all('projects')) {
    // `1cal` is a program and a project: one thing, one node, both records on it.
    const product = draft.named(str(project, 'name'), ['crm:codebases:'])
    if (product) {
      draft.alias(keyOf(project), product.key)
      draft.fact(
        keyOf(project),
        'state',
        `Also ${/^[aeiou]/i.test(str(project, 'status')) ? 'an' : 'a'} ${str(project, 'status')} project, code ${str(project, 'code')}.`,
        project
      )
      continue
    }
    const status = str(project, 'status').toLowerCase()
    const stage = STAGES[status] ?? { id: status || 'none', name: nice(status || 'no stage') }
    // Work for one service stands with that service; the sites and everything else stand under Projects.
    const service = `crm:services:${String(services.get(project.id))}`
    const under = draft.has(service)
      ? (parts.get(draft.at(service)) ?? draft.at(service))
      : 'top:projects'
    const key = `${under}|${stage.id}`
    lots.set(key, { stage, under, projects: [...(lots.get(key)?.projects ?? []), project] })
  }
  const place = (id: string): number => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length)
  for (const { stage, under, projects } of [...lots.values()].sort(
    (a, b) => place(a.stage.id) - place(b.stage.id)
  )) {
    if (under === 'top:projects') {
      draft.node({ key: under, name: 'Projects', kind: 'group', parent: ROOT })
    }
    const top = draft.node({
      key: `stage:${under}:${stage.id}`,
      name: under === 'top:projects' ? stage.name : `Projects, ${stage.name.toLowerCase()}`,
      kind: 'group',
      parent: under
    }).key
    putTogether(book, draft, top, stage.id, projects, spots)
  }
  for (const project of book.all('projects')) {
    const service = `crm:services:${String(services.get(project.id))}`
    draft.relate(keyOf(project), service, 'service')
    const group = book.get('project_groups', members.get(project.id))
    if (group) {
      draft.fact(keyOf(project), 'group', `In the project group ${str(group, 'name')}.`, project)
    }
  }
}

const byName = (a: Entry, b: Entry): number =>
  plainName(a).localeCompare(plainName(b), 'en', { numeric: true })
/** `46.Indhira Nagar` is looked for under I. */
const plainName = (project: Entry): string =>
  str(project, 'name').replace(/^[\d\s.()_-]+(?=[\p{L}])/u, '') || str(project, 'name')

function putTogether(
  book: Book,
  draft: Draft,
  top: string,
  stage: string,
  projects: Entry[],
  spots: Spots
): void {
  const fresh: Entry[] = []
  const known: [Entry, string][] = []
  // A project that stood here before stays where it was, so the groups never change their members by themselves.
  for (const project of [...projects].sort(byName)) {
    const spot = spots(keyOf(project))
    if (
      spot &&
      spot.stage === stage &&
      (spot.parent === top || spot.parent.startsWith(`${top}:`))
    ) {
      known.push([project, spot.parent])
    } else {
      fresh.push(project)
    }
  }
  const parents = new Map(known.map(([project, parent]) => [project.id, parent]))
  const areas = new Map<string, Entry[]>()
  for (const project of fresh) {
    const area = areaOf(
      `${str(project, 'name')} ${str(project, 'address')} ${str(project, 'description')}`
    )
    if (area) {
      areas.set(area, [...(areas.get(area) ?? []), project])
    }
  }
  const taken = new Set(parents.values())
  const split = projects.length > TOGETHER
  const big = [...areas]
    .filter(([area, list]) => taken.has(`${top}:area:${area}`) || (split && list.length >= AN_AREA))
    .sort((a, b) => b[1].length - a[1].length)
  for (const [area, list] of big.slice(0, 11)) {
    for (const project of list) {
      parents.set(project.id, `${top}:area:${area}`)
    }
  }
  const rest = fresh.filter((project) => !parents.has(project.id))
  if (split && known.length === 0 && rest.length > TOGETHER) {
    for (const [name, list] of alphabet(rest)) {
      for (const project of list) {
        parents.set(project.id, `${top}:rest:${name}`)
      }
    }
  }
  const words = `${top}:rest`
  for (const area of [...new Set(parents.values())]
    .filter((key) => key.startsWith(`${top}:area:`))
    .sort()) {
    draft.node({ key: area, name: area.slice(`${top}:area:`.length), kind: 'group', parent: top })
  }
  const letters = [...new Set(parents.values())].filter((key) => key.startsWith(`${words}:`)).sort()
  if (letters.length > 0) {
    const under =
      letters.length + big.length > 12
        ? draft.node({ key: words, name: 'Others, by name', kind: 'group', parent: top }).key
        : top
    for (const key of letters) {
      draft.node({ key, name: key.slice(words.length + 1), kind: 'group', parent: under })
    }
  }
  for (const project of [...projects].sort(byName)) {
    const wanted = parents.get(project.id)
    const parent =
      wanted ?? (letters.length > 0 ? nearest(letters, words.length + 1, plainName(project)) : top)
    projectNode(book, draft, project, parent)
    draft.plan.spots.push({ key: keyOf(project), stage, parent })
  }
}

/** `A to C`, `Sa to Sh` ...: neighbours in the alphabet together, about a dozen each, no beginning in two of them. */
function alphabet(projects: Entry[]): Map<string, Entry[]> {
  const start = (project: Entry, length: number): string => {
    const name = plainName(project)
      .normalize('NFD')
      .replace(/[^\p{L}]/gu, '')
    return /^[A-Za-z]/.test(name)
      ? name.charAt(0).toUpperCase() + name.slice(1, length).toLowerCase()
      : '0-9'
  }
  const sort = (length: number, list: Entry[]): Map<string, Entry[]> => {
    const sorted = new Map<string, Entry[]>()
    for (const project of list) {
      sorted.set(start(project, length), [...(sorted.get(start(project, length)) ?? []), project])
    }
    return sorted
  }
  const pieces = [...sort(1, projects)].flatMap(([letter, list]): [string, Entry[]][] =>
    list.length > TOGETHER + 4 ? [...sort(2, list)] : [[letter, list]]
  )
  const lots: { from: string; to: string; list: Entry[] }[] = []
  for (const [letter, list] of pieces.sort(([one], [other]) => one.localeCompare(other))) {
    const last = lots.at(-1)
    // A letter that was split is not mixed with whole letters: `R to Sa` would hide where the rest of S is.
    if (last && last.to.length === letter.length && last.list.length + list.length <= TOGETHER) {
      last.to = letter
      last.list.push(...list)
    } else {
      lots.push({ from: letter, to: letter, list: [...list] })
    }
  }
  const [before, last] = lots.slice(-2)
  if (before && last && last.list.length <= 3 && before.to.length === last.to.length) {
    before.to = last.to
    before.list.push(...last.list)
    lots.pop()
  }
  return new Map(lots.map(({ from, to, list }) => [from === to ? from : `${from} to ${to}`, list]))
}

function nearest(keys: string[], cut: number, name: string): string {
  return (
    keys.findLast((key) => key.slice(cut).split(' ')[0]!.toLowerCase() <= name.toLowerCase()) ??
    keys[0]!
  )
}

function projectNode(book: Book, draft: Draft, project: Entry, parent: string): void {
  const code = str(project, 'code')
  const key = draft.node({
    key: keyOf(project),
    name: str(project, 'name').replace(/\s+/g, ' ') || code || '(project without a name)',
    kind: 'thing',
    parent,
    note: tidyNote(str(project, 'description'))
  }).key
  const client = personName(book.get('contacts', project.record.client_contact_id))
  const start = niceDay(str(project, 'start_date'))
  const end = niceDay(str(project, 'end_date'))
  const company = str(book.get('companies', project.record.company_id), 'name')
  const manager = personName(book.get('users', project.record.manager_id))
  draft.fact(
    key,
    'state',
    `${nice(str(project, 'status') || 'no status')} project${code ? `, code ${code}` : ''}${start ? `, from ${start}` : ''}${end ? ` to ${end}` : ''}.`,
    project
  )
  const who = [
    client && `Client: ${client}.`,
    company && `Company: ${company}.`,
    manager && `Managed by ${manager}.`
  ]
    .filter(Boolean)
    .join(' ')
  if (who) {
    draft.fact(key, 'who', who, project)
  }
}
