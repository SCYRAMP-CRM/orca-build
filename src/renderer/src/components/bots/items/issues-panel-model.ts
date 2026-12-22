// What the Issues panel shows, worked out from bot items alone: the three views, the groups, each
// issue's progress and its path. Pure: nothing here reads or writes anything.
import {
  botItemLinksOnePerChain,
  isLiveBotItemWorker,
  isOpenBotItemStatus,
  type BotItem,
  type BotItemEvent,
  type BotItemLinkView,
  type BotItemStatus
} from '../../../../../shared/bots/bot-items'
import { botItemCreator, botItemWaitsOnOwner } from './bot-issue-creator'

export function issueBotName(item: Pick<BotItem, 'madeBy' | 'owner'>): string | null {
  const creator = botItemCreator(item)
  return creator.kind === 'owner' ? null : creator.botName
}

export type IssuesView = 'mine' | 'bot' | 'others'
export const ISSUES_VIEWS: readonly IssuesView[] = ['mine', 'bot', 'others']

/** The one view an issue is in. Only a bot raises an item, so none is "made by me": the data does
 *  not say so, and it is not guessed. `people` is set on an item raised in a teammate's chat. */
export function issuesViewOf(item: Pick<BotItem, 'people' | 'status' | 'assignee'>): IssuesView {
  return item.people?.length && botItemWaitsOnOwner(item) ? 'others' : 'bot'
}

export const ISSUES_GROUPS = ['needs', 'working', 'waiting', 'planned', 'done'] as const
export type IssuesGroup = (typeof ISSUES_GROUPS)[number]

export function issuesGroupOf(item: Pick<BotItem, 'status' | 'assignee'>): IssuesGroup {
  if (!isOpenBotItemStatus(item.status)) {
    return 'done'
  }
  if (botItemWaitsOnOwner(item)) {
    return 'needs'
  }
  return item.status === 'working' || item.status === 'waiting' ? item.status : 'planned'
}

/** Open: by group, the newest activity first within one. Finished: the last closed first. */
export function sortIssues<Row extends { item: BotItem }>(
  rows: readonly Row[],
  filter: 'now' | 'done'
): Row[] {
  const rank = (item: BotItem): number => ISSUES_GROUPS.indexOf(issuesGroupOf(item))
  return rows
    .filter((row) => isOpenBotItemStatus(row.item.status) === (filter === 'now'))
    .sort((a, b) =>
      filter === 'now'
        ? rank(a.item) - rank(b.item) || b.item.lastActivityAt - a.item.lastActivityAt
        : (b.item.closedAt ?? b.item.updatedAt) - (a.item.closedAt ?? a.item.updatedAt)
    )
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

export type IssuesCounts = {
  asked: number
  askedThisWeek: number
  working: number
  stuck: number
  done: number
}

export function issuesCounts(items: readonly BotItem[], now: number): IssuesCounts {
  return {
    asked: items.length,
    askedThisWeek: items.filter((item) => now - item.createdAt <= WEEK_MS).length,
    working: items.filter((item) => item.status === 'working').length,
    stuck: items.filter((item) => item.status === 'waiting' || item.status === 'needs_you').length,
    done: items.filter((item) => item.status === 'done').length
  }
}

type WorkLink = Extract<BotItemLinkView, { kind: 'dispatch' | 'pr' }>

export function issueWorkLinks(item: Pick<BotItem, 'links'>): WorkLink[] {
  return botItemLinksOnePerChain(item.links).filter(
    (link): link is WorkLink => link.kind === 'dispatch' || link.kind === 'pr'
  )
}

/** `now`: still going. `missed`: ended without finishing, or can't be read. */
export type IssueSegment = 'done' | 'now' | 'missed' | 'todo'

function workSegment(link: WorkLink): IssueSegment {
  if (link.kind === 'pr') {
    const state = link.pr?.shown ? link.pr.state : null
    return state === 'merged' ? 'done' : state === 'closed' ? 'missed' : 'now'
  }
  if (isLiveBotItemWorker(link.state)) {
    return 'now'
  }
  return link.state === 'completed' ? 'done' : 'missed'
}

/**
 * One issue's progress. An issue has no written plan, so the steps are the real pieces of work linked
 * to it (`work`), else only where its status says it is: raised, started, finished (`stages`).
 */
export type IssueProgress =
  | { kind: 'work'; segments: IssueSegment[]; done: number; total: number }
  | { kind: 'stages'; segments: IssueSegment[]; status: BotItemStatus }

export function issueProgress(item: Pick<BotItem, 'links' | 'status'>): IssueProgress {
  const work = issueWorkLinks(item)
  if (work.length > 0) {
    const segments = work.map(workSegment)
    return {
      kind: 'work',
      segments,
      done: segments.filter((segment) => segment === 'done').length,
      total: segments.length
    }
  }
  const segments: IssueSegment[] =
    item.status === 'done'
      ? ['done', 'done', 'done']
      : item.status === 'canceled'
        ? ['done', 'missed', 'missed']
        : item.status === 'planned'
          ? ['done', 'todo', 'todo']
          : ['done', 'now', 'todo']
  return { kind: 'stages', segments, status: item.status }
}

export type IssuePathStep =
  | { id: string; kind: 'made'; at: number }
  | { id: string; kind: 'status'; at: number; status: BotItemStatus; note: string | null }
  | { id: string; kind: 'worker'; at: number; title: string | null; state: IssueSegment }
  | { id: string; kind: 'reassigned'; at: number }
  | { id: string; kind: 'wait_ended'; at: number }
  | { id: string; kind: 'owner_comment'; at: number; text: string }

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

/** What has happened, oldest first: the status changes and hand-overs in the item's Activity, the
 *  owner's replies, and each worker linked to it. */
export function issuePathSoFar(
  item: Pick<BotItem, 'links' | 'createdAt'>,
  events: readonly BotItemEvent[]
): IssuePathStep[] {
  const steps: IssuePathStep[] = []
  for (const event of events) {
    const { id, at, data } = event
    if (event.kind === 'made') {
      steps.push({ id, kind: 'made', at })
    } else if (event.kind === 'status') {
      const status = text(data.to) as BotItemStatus | null
      if (status) {
        steps.push({ id, kind: 'status', at, status, note: text(data.note) ?? text(data.wait) })
      }
    } else if (event.kind === 'reassigned') {
      steps.push({ id, kind: 'reassigned', at })
    } else if (event.kind === 'wait_ended') {
      steps.push({ id, kind: 'wait_ended', at })
    } else if (event.kind === 'commented' && event.actor.kind === 'owner') {
      const body = text(data.text)
      if (body) {
        steps.push({ id, kind: 'owner_comment', at, text: body })
      }
    }
  }
  for (const link of issueWorkLinks(item)) {
    if (link.kind === 'dispatch') {
      steps.push({
        id: `worker:${link.ref}`,
        kind: 'worker',
        at: link.startedAt ?? item.createdAt,
        title: link.title,
        state: workSegment(link)
      })
    }
  }
  return steps.sort((a, b) => a.at - b.at)
}

export type IssueNextStep =
  | { kind: 'answer'; text: string | null }
  | { kind: 'wait'; text: string }
  | { kind: 'running'; id: string; title: string | null }
  | { kind: 'wake'; id: string; name: string | null }
  | { kind: 'start' }
  | { kind: 'done_when'; text: string }

/** What comes next, only as far as the item itself says: the question waiting, what it waits on, the
 *  workers still running, the linked wait that will wake it, and what done means. */
export function issuePathNext(
  item: Pick<BotItem, 'status' | 'assignee' | 'question' | 'wait' | 'links' | 'doneMeans'>
): IssueNextStep[] {
  if (!isOpenBotItemStatus(item.status)) {
    return []
  }
  const next: IssueNextStep[] = []
  if (botItemWaitsOnOwner(item)) {
    next.push({ kind: 'answer', text: item.question?.gist ?? null })
  }
  if (item.wait) {
    next.push({ kind: 'wait', text: item.wait.text })
  }
  for (const link of issueWorkLinks(item)) {
    if (link.kind === 'dispatch' && isLiveBotItemWorker(link.state)) {
      next.push({ kind: 'running', id: link.ref, title: link.title })
    }
  }
  for (const link of item.links) {
    if (link.kind === 'automation' && link.active) {
      next.push({ kind: 'wake', id: `wake:${next.length}`, name: link.name })
    }
  }
  if (item.status === 'planned' && next.length === 0) {
    next.push({ kind: 'start' })
  }
  if (item.doneMeans?.trim()) {
    next.push({ kind: 'done_when', text: item.doneMeans.trim() })
  }
  return next
}
