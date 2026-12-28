import { describe, expect, it } from 'vitest'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import {
  LAYOUT_LEGACY_STORAGE_KEY,
  LAYOUT_MAX_PANES,
  LAYOUT_STORAGE_KEY,
  parseSnapshot,
  sameSnapshot,
  snapshotOf,
  stateFromSnapshot,
  type LayoutState,
  clampCount,
  defaultLayout,
  parseLayout,
  serializeLayout
} from './layout-model'
import {
  activateTab,
  activeTabOf,
  addEmptyTab,
  closeTab,
  fillTab,
  findTab,
  moveTab,
  openChatInNewTab,
  phoneRow,
  showChat,
  setCount,
  setFocused
} from './layout-ops'
import { chatRowMatches, listLayoutChats, resolvePane, workspaceFallbackName } from './layout-chats'

function chatTab(worktreeId: string, sessionId: string, label = 'Chat'): Tab {
  return {
    id: `agent-session:${sessionId}`,
    entityId: sessionId,
    groupId: `g-${worktreeId}`,
    worktreeId,
    contentType: 'agent-session',
    label,
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 1,
    agentSessionAgent: 'claude'
  } as Tab
}

const ref = (worktreeId: string, sessionId: string) => ({
  worktreeId,
  sessionId,
  tabId: `agent-session:${sessionId}`
})

function layoutOf(screens: string[][], focused = 0): LayoutState {
  return stateFromSnapshot(
    {
      screens: screens.map((ids) => ({
        tabs: ids.map((id) => ref(`wt-${id}`, id)),
        activeIndex: 0
      }))
    },
    focused
  )
}

const idsOf = (state: LayoutState, screen: number): (string | null)[] =>
  state.screens[screen].tabs.map((tab) => tab?.sessionId ?? null)

describe('layout model', () => {
  it('keeps the screen count between 1 and 6', () => {
    expect(clampCount(0)).toBe(1)
    expect(clampCount(9)).toBe(6)
    expect(clampCount(3.9)).toBe(3)
    expect(clampCount('x')).toBe(1)
    expect(setCount(defaultLayout(), 6).count).toBe(6)
    expect(setCount(defaultLayout(), 99).count).toBe(6)
    expect(defaultLayout().screens).toHaveLength(LAYOUT_MAX_PANES)
  })

  it('shows a chat that is already a tab, on any screen, and replaces nothing (point 2)', () => {
    const state = layoutOf(
      [
        ['a', 'b'],
        ['c', 'd']
      ],
      0
    )
    const next = showChat(state, ref('wt-d', 'd'))
    expect(idsOf(next, 0)).toEqual(['a', 'b'])
    expect(idsOf(next, 1)).toEqual(['c', 'd'])
    expect(next.screens[1].activeIndex).toBe(1)
    // That screen is now the one last used.
    expect(next.focusedIndex).toBe(1)
  })

  it('puts a pressed chat in the place of the tab in use on the screen last used (point 3)', () => {
    let state = layoutOf([['home1', 'home3'], ['c']], 0)
    state = activateTab(state, 0, 0)
    const next = showChat(state, ref('wt-home2', 'home2'))
    expect(idsOf(next, 0)).toEqual(['home2', 'home3'])
    expect(next.screens[0].activeIndex).toBe(0)
    // The other screen is untouched, and the tab row has not grown.
    expect(idsOf(next, 1)).toEqual(['c'])
    // The replaced chat only left the row; the same press on screen 2 replaces there.
    const onSecond = showChat(activateTab(next, 1, 0), ref('wt-x', 'x'))
    expect(idsOf(onSecond, 0)).toEqual(['home2', 'home3'])
    expect(idsOf(onSecond, 1)).toEqual(['x'])
  })

  it('takes the first tab of an empty screen when a chat is pressed', () => {
    const next = showChat(defaultLayout(), ref('wt-a', 'a'))
    expect(idsOf(next, 0)).toEqual(['a'])
    expect(activeTabOf(next, 0)?.sessionId).toBe('a')
  })

  it('adds an empty tab with the plus, and the next chat pressed fills it (point 5)', () => {
    let state = layoutOf([['a', 'b']], 0)
    state = addEmptyTab(state, 0)
    expect(idsOf(state, 0)).toEqual(['a', 'b', null])
    expect(state.screens[0].activeIndex).toBe(2)
    // A second press of the plus does not pile up empty tabs.
    expect(idsOf(addEmptyTab(state, 0), 0)).toEqual(['a', 'b', null])
    const filled = showChat(state, ref('wt-c', 'c'))
    expect(idsOf(filled, 0)).toEqual(['a', 'b', 'c'])
    // The picker of the empty tab fills it the same way.
    expect(idsOf(fillTab(state, 0, 2, ref('wt-d', 'd')), 0)).toEqual(['a', 'b', 'd'])
    // Closing the empty tab leaves the chats as they were.
    expect(idsOf(closeTab(state, 0, 2), 0)).toEqual(['a', 'b'])
  })

  it('opens in a new tab after the one in use, or shows the existing one', () => {
    let state = layoutOf([['a', 'b', 'c']], 0)
    state = activateTab(state, 0, 1)
    const next = openChatInNewTab(state, ref('wt-n', 'n'))
    expect(idsOf(next, 0)).toEqual(['a', 'b', 'n', 'c'])
    expect(next.screens[0].activeIndex).toBe(2)
    expect(idsOf(openChatInNewTab(next, ref('wt-a', 'a')), 0)).toEqual(['a', 'b', 'n', 'c'])
    expect(idsOf(openChatInNewTab(defaultLayout(), ref('wt-n', 'n')), 0)).toEqual(['n'])
  })

  it('a chat is in one place only: a repeated chat in a saved layout keeps its first place', () => {
    const parsed = parseSnapshot({
      screens: [
        { tabs: [ref('wt-a', 'a'), ref('wt-b', 'b')], activeIndex: 1 },
        { tabs: [ref('wt-a', 'a'), ref('wt-c', 'c')], activeIndex: 5 }
      ]
    })
    expect(parsed.screens[0].tabs.map((tab) => tab.sessionId)).toEqual(['a', 'b'])
    expect(parsed.screens[1].tabs.map((tab) => tab.sessionId)).toEqual(['c'])
    expect(parsed.screens[1].activeIndex).toBe(0)
  })

  it('closing a tab only takes it out of the row and shows a neighbour', () => {
    let state = layoutOf([['a', 'b', 'c']], 0)
    state = activateTab(state, 0, 1)
    const closedActive = closeTab(state, 0, 1)
    expect(idsOf(closedActive, 0)).toEqual(['a', 'c'])
    expect(closedActive.screens[0].activeIndex).toBe(1)
    const closedBefore = closeTab(state, 0, 0)
    expect(closedBefore.screens[0].activeIndex).toBe(0)
    expect(activeTabOf(closedBefore, 0)?.sessionId).toBe('b')
    const empty = closeTab(closeTab(closeTab(state, 0, 0), 0, 0), 0, 0)
    expect(idsOf(empty, 0)).toEqual([])
    expect(activeTabOf(empty, 0)).toBeNull()
  })

  it('reorders a row and moves a tab to the other screen', () => {
    const state = layoutOf([['a', 'b', 'c'], ['d']], 0)
    expect(idsOf(moveTab(state, 0, 0, 0, 2), 0)).toEqual(['b', 'c', 'a'])
    const moved = moveTab(state, 0, 1, 1, 0)
    expect(idsOf(moved, 0)).toEqual(['a', 'c'])
    expect(idsOf(moved, 1)).toEqual(['b', 'd'])
    expect(moved.screens[1].activeIndex).toBe(0)
    expect(moved.focusedIndex).toBe(1)
    expect(findTab(moved, ref('wt-b', 'b'))).toEqual({ screen: 1, index: 0 })
    expect(moveTab(state, 0, 0, 5, 0)).toBe(state)
  })

  it('joins the tabs of removed screens to the last one shown, so nothing is lost', () => {
    const state = layoutOf([['a'], ['b'], ['c', 'd']], 2)
    const fewer = setCount(state, 2)
    expect(fewer.count).toBe(2)
    expect(idsOf(fewer, 1)).toEqual(['b', 'c', 'd'])
    expect(idsOf(fewer, 2)).toEqual([])
    expect(fewer.focusedIndex).toBe(1)
    expect(idsOf(setCount(fewer, 3), 2)).toEqual([])
  })

  it('hands snapshots between parts: no empty tabs, the open tab stays the same chat', () => {
    let state = layoutOf([['a', 'b'], ['c']], 0)
    state = activateTab(addEmptyTab(state, 0), 0, 1)
    const snapshot = snapshotOf(state)
    expect(snapshot.screens[0].tabs.map((tab) => tab.sessionId)).toEqual(['a', 'b'])
    expect(snapshot.screens[0].activeIndex).toBe(1)
    const shown = stateFromSnapshot(snapshot)
    expect(shown.count).toBe(2)
    expect(sameSnapshot(snapshotOf(shown), snapshot)).toBe(true)
    expect(sameSnapshot(snapshot, parseSnapshot({ screens: [] }))).toBe(false)
    expect(parseSnapshot(undefined).screens).toEqual([{ tabs: [], activeIndex: 0 }])
    // An empty tab that was open leaves the chat before it open.
    const emptyOpen = addEmptyTab(layoutOf([['a', 'b']], 0), 0)
    expect(snapshotOf(emptyOpen).screens[0].activeIndex).toBe(1)
  })

  it('shows a phone one row with every screen in screen order, without merging the saved screens', () => {
    const state = layoutOf(
      [
        ['a', 'b'],
        ['c', 'd']
      ],
      0
    )
    expect(phoneRow(state).map((entry) => `${entry.screen}:${entry.tab?.sessionId}`)).toEqual([
      '0:a',
      '0:b',
      '1:c',
      '1:d'
    ])
    // Reading the row changes nothing.
    expect(idsOf(state, 0)).toEqual(['a', 'b'])
    expect(idsOf(state, 1)).toEqual(['c', 'd'])
  })

  it('round-trips through its saved text and ignores damage', () => {
    let state = showChat(setCount(defaultLayout(), 3), ref('wt-c', 's3'))
    state = addEmptyTab(setFocused(state, 2), 2)
    state = { ...state, focusedIndex: 2 }
    expect(parseLayout(JSON.parse(serializeLayout(state)))).toEqual(state)
    expect(parseLayout(null)).toEqual(defaultLayout())
    expect(parseLayout('nope')).toEqual(defaultLayout())
    const damaged = parseLayout({
      count: 3,
      screens: [
        { tabs: [{ worktreeId: 5 }, ref('wt-a', 's1'), ref('wt-a', 's1')], activeIndex: 9 }
      ],
      focusedIndex: 9
    })
    expect(idsOf(damaged, 0)).toEqual(['s1'])
    expect(damaged.screens[0].activeIndex).toBe(0)
    expect(damaged.focusedIndex).toBe(2)
  })

  it('carries over the columns of the first Layout button, one tab each', () => {
    const old = {
      count: 3,
      panes: [null, ref('wt-b', 'b'), ref('wt-c', 'c'), null, null, null],
      focusedIndex: 1
    }
    const state = parseLayout(old)
    expect(state.count).toBe(3)
    expect(idsOf(state, 0)).toEqual([])
    expect(idsOf(state, 1)).toEqual(['b'])
    expect(idsOf(state, 2)).toEqual(['c'])
    expect(LAYOUT_STORAGE_KEY).not.toBe(LAYOUT_LEGACY_STORAGE_KEY)
  })

  it('finds a chat by its session, and reports a closed or gone chat as missing', () => {
    const tabs = { 'wt-a': [chatTab('wt-a', 's1')] }
    expect(resolvePane(ref('wt-a', 's1'), tabs).status).toBe('ready')
    // The tab id can change after a reload; the session still names the chat.
    expect(resolvePane({ ...ref('wt-a', 's1'), tabId: 'old-id' }, tabs).status).toBe('ready')
    expect(resolvePane(ref('wt-a', 'other'), tabs).status).toBe('missing')
    expect(resolvePane(ref('wt-gone', 's1'), tabs).status).toBe('missing')
    expect(resolvePane(ref('wt-a', 's1'), { 'wt-a': [] }).status).toBe('missing')
  })

  it('lists the chats of every known workspace, with names, and skips unknown workspaces', () => {
    const tabs = {
      'wt-b': [chatTab('wt-b', 's2', 'Second')],
      'wt-a': [
        chatTab('wt-a', 's1', 'First'),
        { ...chatTab('wt-a', 'x'), contentType: 'terminal' } as Tab
      ],
      'wt-unknown': [chatTab('wt-unknown', 's9')]
    }
    const names: Record<string, { name: string; project: string | null }> = {
      'wt-a': { name: 'Alpha', project: 'Proj' },
      'wt-b': { name: 'Beta', project: null }
    }
    const rows = listLayoutChats(tabs, { workspaceName: (id) => names[id] ?? null })
    expect(rows.map((row) => [row.workspaceName, row.title, row.sessionId])).toEqual([
      ['Alpha', 'First', 's1'],
      ['Beta', 'Second', 's2']
    ])
    expect(chatRowMatches(rows[0]!, 'proj')).toBe(true)
    expect(chatRowMatches(rows[0]!, 'beta')).toBe(false)
    expect(chatRowMatches(rows[0]!, '  ')).toBe(true)
  })

  it('names a removed workspace by its folder', () => {
    expect(workspaceFallbackName('repo-1::C:/work/orca/workspaces/proj/Gamma')).toBe('Gamma')
    expect(workspaceFallbackName('repo-1::C:\\work\\Delta\\')).toBe('Delta')
    expect(workspaceFallbackName('plain')).toBe('plain')
  })
})
