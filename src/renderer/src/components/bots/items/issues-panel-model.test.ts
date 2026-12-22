import { describe, expect, it } from 'vitest'
import type { BotItem, BotItemEvent } from '../../../../../shared/bots/bot-items'
import {
  issuePathNext,
  issuePathSoFar,
  issueProgress,
  issuesCounts,
  issuesGroupOf,
  issuesViewOf,
  sortIssues
} from './issues-panel-model'
import { issuesPanelShown, selectFloorChatIds, type IssuesPanelState } from './issues-panel-state'

const DAY = 24 * 60 * 60 * 1000

function item(patch: Partial<BotItem> = {}): BotItem {
  return {
    uid: 'u1',
    number: 1,
    owner: { botId: 'b1', name: 'Design Bot' },
    title: 'Title',
    description: null,
    doneMeans: null,
    status: 'planned',
    chat: { id: 'c1', kind: 'home', title: null },
    madeBy: null,
    question: null,
    closeNote: null,
    wait: null,
    links: [],
    version: 1,
    lastEventId: 'e1',
    othersLastEventId: 'e1',
    snoozedUntil: null,
    lastActivityAt: 0,
    createdAt: 0,
    updatedAt: 0,
    closedAt: null,
    ...patch
  }
}

describe('the Issues panel’s views and groups', () => {
  it('never guesses that the viewer made an issue', () => {
    expect(issuesViewOf(item({ status: 'needs_you' }))).toBe('bot')
    const people = [{ accountId: 'a1', name: 'Priya' }]
    expect(issuesViewOf(item({ status: 'needs_you', people }))).toBe('others')
    expect(issuesViewOf(item({ status: 'working', people }))).toBe('bot')
  })

  it('puts what needs the owner first and finished issues last closed first', () => {
    const rows = [
      { item: item({ uid: 'planned' }) },
      { item: item({ uid: 'needs', status: 'needs_you' }) },
      { item: item({ uid: 'old', status: 'done', closedAt: 1 }) },
      { item: item({ uid: 'new', status: 'canceled', closedAt: 2 }) }
    ]
    expect(sortIssues(rows, 'now').map((row) => row.item.uid)).toEqual(['needs', 'planned'])
    expect(sortIssues(rows, 'done').map((row) => row.item.uid)).toEqual(['new', 'old'])
    expect(issuesGroupOf(item({ status: 'working', assignee: { kind: 'owner' } }))).toBe('needs')
  })

  it('counts what was asked this week, what works, what is stuck and what is done', () => {
    const now = 10 * DAY
    expect(
      issuesCounts(
        [
          item({ status: 'working', createdAt: now }),
          item({ status: 'waiting', createdAt: 0 }),
          item({ status: 'done', createdAt: now - DAY })
        ],
        now
      )
    ).toEqual({ asked: 3, askedThisWeek: 2, working: 1, stuck: 1, done: 1 })
  })
})

describe('one issue’s progress and path', () => {
  const worker = (ref: string, state: string) =>
    ({ kind: 'dispatch', ref, state, title: ref, startedAt: 5 }) as unknown as BotItem['links'][0]

  it('counts the linked workers, else shows only how far its status says', () => {
    expect(
      issueProgress(item({ links: [worker('a', 'completed'), worker('b', 'failed')] }))
    ).toMatchObject({ kind: 'work', segments: ['done', 'missed'], done: 1, total: 2 })
    expect(issueProgress(item({ status: 'working' }))).toMatchObject({
      kind: 'stages',
      segments: ['done', 'now', 'todo']
    })
  })

  it('tells the steps from Activity and the next ones from the item', () => {
    const event = (id: string, kind: string, data: Record<string, unknown>, at: number) =>
      ({ id, kind, data, at, actor: { kind: 'owner' } }) as unknown as BotItemEvent
    const steps = issuePathSoFar(item({ links: [worker('a', 'completed')] }), [
      event('1', 'made', {}, 1),
      event('2', 'status', { to: 'working' }, 4),
      event('3', 'commented', { text: 'go on' }, 9),
      event('4', 'edited', {}, 10)
    ])
    expect(steps.map((step) => step.kind)).toEqual(['made', 'status', 'worker', 'owner_comment'])
    expect(
      issuePathNext(item({ status: 'waiting', wait: { text: 'the release', at: 1 } }))
    ).toEqual([{ kind: 'wait', text: 'the release' }])
    expect(issuePathNext(item())).toEqual([{ kind: 'start' }])
    expect(issuePathNext(item({ status: 'done', doneMeans: 'shipped' }))).toEqual([])
  })
})

describe('when the Issues panel is on screen', () => {
  const panel: IssuesPanelState = {
    scope: { kind: 'bot', botKey: 'k', name: 'Design Bot' },
    routeRequestId: 3,
    workspaceId: 'w1',
    maximized: false,
    view: null,
    filter: 'now',
    selected: null,
    tab: 'issue',
    diagram: false,
    replying: false
  }

  it('leaves on any sidebar tab press, and one bot’s on a chat switch', () => {
    const app = { rightSidebarRouteRequestId: 3, activeWorktreeId: 'w1' }
    expect(issuesPanelShown(panel, app)).toBe(true)
    expect(issuesPanelShown(panel, { ...app, rightSidebarRouteRequestId: 4 })).toBe(false)
    expect(issuesPanelShown(panel, { ...app, activeWorktreeId: 'w2' })).toBe(false)
    expect(
      issuesPanelShown({ ...panel, scope: { kind: 'lead' } }, { ...app, activeWorktreeId: 'w2' })
    ).toBe(true)
  })

  it('reads a Floor’s chats from the tabs open in its workspaces', () => {
    const app = {
      worktreesByRepo: { r1: [{ id: 'w1' }] },
      unifiedTabsByWorktree: {
        w1: [
          { contentType: 'agent-session', entityId: 'c1' },
          { contentType: 'editor', entityId: 'file' }
        ]
      }
    } as unknown as Parameters<typeof selectFloorChatIds>[0]
    expect(selectFloorChatIds(app, 'r1')).toEqual(['c1'])
    expect(selectFloorChatIds(app, 'other')).toEqual([])
  })
})
