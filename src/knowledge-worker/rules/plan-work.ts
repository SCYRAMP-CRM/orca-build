import type { Entry } from '../types.ts'
import { type Book, nice, niceDay, personName, sameName, str } from './book.ts'
import { type Draft, keyOf, pillarKey, ROOT } from './draft.ts'

/** Where a task without a place of its own was put on an earlier night: a node's key, or null when it is not known yet. */
export type Placed = (taskKey: string) => string | null

/** Work, texts and files: tasks, ways of working, documents and folders. */
export function planWork(book: Book, draft: Draft, placed: Placed): void {
  waysOfWorking(book, draft)
  tasks(book, draft, placed)
  files(book, draft)
  notes(book, draft)
}

/** A note about a project opens from the project; what it says stays in the CRM until Claude reads it. */
function notes(book: Book, draft: Draft): void {
  for (const note of book.all('notes')) {
    const node = `crm:projects:${String(note.record.entity_id)}`
    if (str(note, 'entity_type') === 'project' && draft.has(node)) {
      draft.crmLink(
        node,
        'documents',
        note,
        str(note, 'title') || 'Note',
        'Note',
        str(note, 'created_at')
      )
    }
  }
}

/** The node a record names by itself: its project, its part of a service, its service, its codebase or its company. */
export function placeOf(book: Book, draft: Draft, entry: Entry): string | null {
  const r = entry.record
  const service =
    r.service_id ??
    (r.target_type === 'service'
      ? r.target_id
      : r.scope_level === 'service'
        ? r.scope_id
        : undefined)
  const pillar = str(entry, 'service_pillar') || str(entry, 'pillar')
  const wanted = [
    `crm:projects:${String(r.project_id ?? (r.target_type === 'project' ? r.target_id : ''))}`,
    `crm:codebases:${String(r.codebase_id)}`,
    service && pillar ? pillarKey(String(service), pillar) : '',
    `crm:services:${String(service)}`,
    `crm:companies:${String(r.company_id ?? (r.target_type === 'company' ? r.target_id : ''))}`
  ]
  const own = wanted.find((key) => draft.has(key))
  if (own) {
    return draft.at(own)
  }
  if (pillar) {
    const named = draft.plan.nodes.filter(
      (node) => node.key.startsWith('pillar:') && sameName(node.name, nice(pillar))
    )
    return named.length === 1 && !entry.record.target_id ? named[0]!.key : null
  }
  return null
}

function tasks(book: Book, draft: Draft, placed: Placed): void {
  const goals = new Map(book.all('goals').map((goal) => [goal.id, goal]))
  const found = new Map<string, string | null>()
  // A goal without a place of its own belongs where the goal above it belongs.
  const goalPlace = (id: string, depth = 0): string | null => {
    const known = found.get(id)
    if (known !== undefined) {
      return known
    }
    const goal = goals.get(id)
    const place =
      goal && depth < 12
        ? (placeOf(book, draft, goal) ?? goalPlace(String(goal.record.parent_goal_id), depth + 1))
        : null
    found.set(id, place)
    return place
  }
  const names = new NamesIn(draft)
  const waiting = { todo: 'To do', done: 'Done', left: 'Set aside' }
  for (const task of [...goals.values(), ...book.all('tasks')]) {
    const place =
      task.type === 'goals'
        ? goalPlace(task.id)
        : (placeOf(book, draft, task) ?? goalPlace(String(task.record.goal_id)))
    const who = nice(personName(book.get('users', task.record.owner_id ?? task.record.assigned_to)))
    const due = niceDay(str(task, 'due_date'))
    const sub = [nice(str(task, 'status')), who, due && `due ${due}`].filter(Boolean).join(' · ')
    const top = goalAbove(goals, task)
    const title = str(task, 'title')
    if (!title) {
      continue
    }
    const said = placed(keyOf(task))
    const known =
      place ??
      (said && draft.has(said) && said !== ROOT ? said : null) ??
      names.find(title) ??
      (top === task ? null : names.find(str(top, 'title')))
    if (known) {
      draft.crmLink(known, 'tasks', task, title, sub, task.changed ?? '')
      continue
    }
    // Nothing says where it belongs: it waits in plain sight until Claude or a person puts it somewhere.
    const status = str(task, 'status')
    const state = status === 'done' ? 'done' : status === 'abandoned' ? 'left' : 'todo'
    const all = draft.node({
      key: 'top:goals',
      name: 'Goals and tasks',
      kind: 'group',
      parent: ROOT
    }).key
    const node = draft.node({
      key: `goals:${state}`,
      name: waiting[state],
      kind: 'group',
      parent: all
    }).key
    draft.crmLink(node, 'tasks', task, title, sub, task.changed ?? '')
    if (said === null && state === 'todo') {
      draft.plan.looseTasks.push({
        key: keyOf(task),
        title,
        hint: str(goals.get(String(task.record.parent_goal_id)), 'title')
      })
    }
  }
}

function goalAbove(goals: Map<string, Entry>, task: Entry): Entry {
  let at = task
  for (let i = 0; i < 12; i += 1) {
    const above = goals.get(String(at.record.parent_goal_id ?? at.record.goal_id))
    if (!above) {
      return at
    }
    at = above
  }
  return at
}

/** Finds the one product, service, company or project a title names in full. Two different ones, or a short name, say nothing. */
class NamesIn {
  private readonly names: { key: string; words: RegExp }[] = []

  constructor(draft: Draft) {
    const seen = new Map<string, string>()
    for (const node of draft.plan.nodes) {
      const name = node.name.toLowerCase()
      const strong = /^crm:(?:codebases|services|companies|marketing_projects):/.test(node.key)
      if (
        !strong &&
        !(
          node.key.startsWith('crm:projects:') &&
          /\p{L}{3,}.*\p{L}{3,}/u.test(name) &&
          name.length >= 8
        )
      ) {
        continue
      }
      if (name.length < 4 || COMMON_NAMES.has(name)) {
        continue
      }
      const words = (name.match(/[\p{L}\p{N}]+/gu) ?? []).join('[^\\p{L}\\p{N}]*')
      seen.set(words, seen.has(words) ? '' : node.key)
    }
    for (const [words, key] of seen) {
      if (key) {
        this.names.push({
          key,
          words: new RegExp(`(?<![\\p{L}\\p{N}])${words}(?![\\p{L}\\p{N}])`, 'iu')
        })
      }
    }
  }

  find(title: string): string | null {
    const found = this.names.filter(({ words }) => words.test(title))
    return found.length === 1 ? found[0]!.key : null
  }
}
const COMMON_NAMES = new Set([
  'other',
  'general',
  'shared',
  'course',
  'courses',
  'conversations',
  'test',
  'demo',
  'feasibility'
])

function waysOfWorking(book: Book, draft: Draft): void {
  const how = (): string =>
    draft.node({ key: 'top:how', name: 'How we work', kind: 'group', parent: ROOT }).key
  for (const sop of book.all('sops')) {
    if (sop.record.is_current === false) {
      continue
    }
    const place = placeOf(book, draft, sop) ?? how()
    const steps = book
      .all('sop_nodes')
      .filter((step) => step.record.sop_id === sop.id && !step.record.parent_id)
      .sort((a, b) => Number(a.record.sort_order) - Number(b.record.sort_order))
    const name = str(sop, 'name')
    // One step, or a name without a word, is a draft: it opens from its place, but it is no branch.
    if (steps.length < 2 || !/\p{L}{3}/u.test(name)) {
      draft.crmLink(place, 'documents', sop, name, 'Way of working', sop.changed ?? '')
      continue
    }
    const key = draft.node({
      key: keyOf(sop),
      name,
      kind: 'thing',
      parent: place,
      note: str(sop, 'description')
    }).key
    let before: string | undefined
    for (const step of steps.slice(0, 20)) {
      before = draft.node({
        key: keyOf(step),
        name: str(step, 'title') || 'Step',
        kind: 'thing',
        parent: key,
        rel: 'step',
        ...(before ? { after: before } : {}),
        note: [str(step, 'description'), str(step, 'body_markdown')].filter(Boolean).join('\n\n')
      }).key
    }
  }
  for (const [type, title] of [
    ['wiki_pages', 'title'],
    ['knowledge_bank_entries', 'title'],
    ['questions', 'title'],
    ['scopes_of_work', 'title']
  ] as const) {
    for (const entry of book.all(type)) {
      const place = placeOf(book, draft, entry) ?? how()
      const sub = {
        wiki_pages: 'Wiki page',
        knowledge_bank_entries: 'Knowledge Bank',
        questions: 'Question and answer',
        scopes_of_work: 'Scope of work'
      }[type]
      draft.crmLink(place, 'documents', entry, str(entry, title), sub, entry.changed ?? '')
    }
  }
}

const DOCUMENT = /\.(?:pdf|docx?|xlsx?|pptx?|odt|ods|odp|rtf|dwg|dxf|skp|kmz|kml|csv)$/i

/** A project's folders as links, and the documents in it one by one. Program files and logs are only counted with their folder. */
function files(book: Book, draft: Draft): void {
  const groups = new Map(book.all('file_groups').map((group) => [group.id, group]))
  const projectOf = (id: unknown, depth = 0): string | null => {
    const group = typeof id === 'string' ? groups.get(id) : undefined
    if (!group || depth > 20) {
      return null
    }
    return typeof group.record.project_id === 'string'
      ? group.record.project_id
      : projectOf(group.record.parent_id, depth + 1)
  }
  const inside = new Map<string, number>()
  for (const file of book.all('files')) {
    const top = topFolder(groups, file.record.group_id)
    if (top) {
      inside.set(top, (inside.get(top) ?? 0) + 1)
    }
    const node = `crm:projects:${projectOf(file.record.group_id)}`
    const name = str(file, 'file_name')
    if (DOCUMENT.test(name) && draft.has(node)) {
      draft.crmLink(
        node,
        'files',
        file,
        name,
        str(groups.get(String(file.record.group_id)), 'name'),
        str(file, 'created_at')
      )
    }
  }
  for (const group of groups.values()) {
    const node = `crm:projects:${projectOf(group.id)}`
    if (!group.record.parent_id && draft.has(node)) {
      const count = inside.get(group.id) ?? 0
      draft.crmLink(
        node,
        'files',
        group,
        str(group, 'name'),
        `Folder, ${count} ${count === 1 ? 'file' : 'files'}`,
        group.changed ?? ''
      )
    }
  }
}

function topFolder(groups: Map<string, Entry>, id: unknown): string | null {
  let at = typeof id === 'string' ? groups.get(id) : undefined
  for (let depth = 0; at?.record.parent_id && depth < 20; depth += 1) {
    at = groups.get(String(at.record.parent_id)) ?? undefined
  }
  return at?.id ?? null
}
