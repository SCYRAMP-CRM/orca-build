import { Book, niceDay, str } from './rules/book.ts'
import type { OrcaItem } from './sources/orca-store.ts'
import type { WorkerState } from './state.ts'
import type { Engine, Entry } from './types.ts'

type Notice = { key: string; text: string; nodes: string[]; action: 'look' | 'answer' }
const DAY = 864e5
const many = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`

/** What needs a person, counted by code and said in one line each. The same line is not said again within a week. */
export function findNotices(
  entries: Entry[],
  items: OrcaItem[],
  nodeOf: (key: string) => string | null,
  root: string,
  questions: number,
  now = Date.now()
): Notice[] {
  const book = new Book(entries)
  const notices: Notice[] = []
  const at = (key: string): string[] => [nodeOf(key) ?? root]
  if (questions > 0) {
    notices.push({
      key: 'questions',
      text: `${many(questions, 'thing', 'things')} said in two ways. Say which is right.`,
      nodes: [root],
      action: 'answer'
    })
  }
  const mine = items.filter((item) => item.status === 'needs_you')
  if (mine.length > 0) {
    const oldest = mine.reduce((a, b) => (a.updatedAt < b.updatedAt ? a : b))
    notices.push({
      key: 'issues',
      text: `${many(mine.length, 'issue waits', 'issues wait')} for you, the oldest since ${niceDay(oldest.updatedAt)}.`,
      nodes: at('orca:product'),
      action: 'look'
    })
  }
  const open = [...book.all('goals'), ...book.all('tasks')].filter(
    (task) => !['done', 'abandoned', 'cancelled', 'canceled'].includes(str(task, 'status'))
  )
  const dueIn = (task: Entry): number => (Date.parse(str(task, 'due_date')) - now) / DAY
  const soon = open.filter((task) => dueIn(task) >= -1 && dueIn(task) <= 7)
  if (soon.length > 0) {
    notices.push({
      key: 'soon',
      text: `${many(soon.length, 'task is', 'tasks are')} due within a week, first: ${str(soon.sort((a, b) => dueIn(a) - dueIn(b))[0], 'title').slice(0, 90)}.`,
      nodes: [root],
      action: 'look'
    })
  }
  const late = open.filter((task) => dueIn(task) < -1)
  if (late.length > 0) {
    notices.push({
      key: 'late',
      text: `${many(late.length, 'task is', 'tasks are')} past the day and not closed.`,
      nodes: [root],
      action: 'look'
    })
  }
  const unnamed = book
    .all('projects')
    .filter(
      (project) => !project.record.client_contact_id && str(project, 'status').includes('working')
    )
  if (unnamed.length > 0) {
    notices.push({
      key: 'clients',
      text: `${many(unnamed.length, 'running project has', 'running projects have')} no client in the CRM.`,
      nodes: at('top:projects'),
      action: 'look'
    })
  }
  return notices
}

export async function sendNotices(
  engine: Engine,
  state: WorkerState,
  notices: Notice[]
): Promise<number> {
  let sent = 0
  for (const { key, text, nodes, action } of notices.slice(0, 7)) {
    const last = state.mark(`notice:${key}`)
    if (last && Date.now() - Number(last) < 7 * DAY) {
      continue
    }
    try {
      await engine.call('notice.add', { text, nodes, action })
      state.setMark(`notice:${key}`, String(Date.now()))
      sent += 1
    } catch {
      break
    }
  }
  return sent
}
