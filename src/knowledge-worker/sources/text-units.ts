import { Book, str } from '../rules/book.ts'
import type { Entry, Unit } from '../types.ts'
import { onlyWords } from './units.ts'

const DAY = 864e5

/** Texts of the CRM worth reading once: notes, what a task asks for, answers, scopes. Short or empty ones are passed over. */
export function textUnits(
  entries: Entry[],
  nodeOf: (key: string) => string | null,
  now = Date.now()
): Unit[] {
  const book = new Book(entries)
  const units: Unit[] = []
  const add = (
    entry: Entry,
    kind: Unit['kind'],
    title: string,
    body: string,
    node: string | null,
    label: string
  ): void => {
    const text = onlyWords(body, 2500)
    if (text.length < 40) {
      return
    }
    units.push({
      key: `crm:${entry.type}:${entry.id}`,
      kind,
      title: title.slice(0, 120),
      text,
      at: entry.changed ?? new Date(now).toISOString(),
      node,
      source: {
        kind: 'crm',
        ref: `${entry.type}:${entry.id}`,
        title: `${label}: ${title}`.slice(0, 120)
      },
      from: [{ type: entry.type, id: entry.id }],
      private: false
    })
  }
  for (const note of book.all('notes')) {
    const about = str(note, 'entity_type')
    const target = note.record.entity_id
    // Notes on a person, a contact or a lead may say where that person lives: they stay in the CRM and no model reads them.
    if (about !== 'project') {
      continue
    }
    const on = str(book.get('projects', target), 'name')
    add(
      note,
      'note',
      str(note, 'title') || on,
      str(note, 'content'),
      nodeOf(`crm:projects:${String(target)}`),
      'Note'
    )
  }
  for (const question of book.all('questions')) {
    add(
      question,
      'text',
      str(question, 'title'),
      str(question, 'answer_md'),
      nodeOf(`crm:services:${String(question.record.service_id)}`),
      'Question'
    )
  }
  for (const scope of book.all('scopes_of_work')) {
    add(
      scope,
      'text',
      str(scope, 'title'),
      str(scope, 'description'),
      nodeOf(`crm:services:${String(scope.record.service_id)}`),
      'Scope'
    )
  }
  for (const type of ['goals', 'tasks']) {
    for (const task of book.all(type)) {
      const node = nodeOf(`crm:projects:${String(task.record.project_id)}`)
      add(
        task,
        'task',
        str(task, 'title'),
        `(${str(task, 'status')}) ${str(task, 'description')}`,
        node,
        'Task'
      )
    }
  }
  return units.sort((a, b) => b.at.localeCompare(a.at))
}

/** This week first, then back in time. */
export const newestFirst = (units: Unit[]): Unit[] =>
  [...units].sort((a, b) => b.at.localeCompare(a.at))
export const since = (days: number, now = Date.now()): string =>
  new Date(now - days * DAY).toISOString()
