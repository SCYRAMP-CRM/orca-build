// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { defaultLayout } from './layout-model'
import { useLayoutStore } from './layout-store'
import { useLayoutChatDirectory } from './layout-chat-directory'

// The chat view itself needs a live runtime; these tests check WHICH chat each place shows.
vi.mock('./LayoutChatView', () => ({
  LayoutChatView: ({ tab }: { tab: Tab }) => <div data-stub-chat={tab.entityId} />
}))
vi.mock('./layout-chat-directory', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  LayoutChatDirectoryFeeders: () => null
}))
const ensureSpy = vi.hoisted(() => vi.fn())
vi.mock('./ensure-layout-chat-tabs', () => ({
  useEnsureActiveChatTabs: (...args: unknown[]) => ensureSpy(...args)
}))
vi.mock('./use-one-screen-mode', () => ({ useOneScreenMode: () => false }))
vi.mock('@/app-shell/platform/web-client-location', () => ({ isWebClientLocation: () => true }))

import { TooltipProvider } from '@/components/ui/tooltip'
import { LayoutFrame } from './LayoutFrame'

const WT = (id: string): string => `folder:wt-${id}`

function chat(id: string): Tab {
  return {
    id: `agent-session:${id}`,
    entityId: id,
    groupId: `g-${id}`,
    worktreeId: WT(id),
    contentType: 'agent-session',
    label: `Chat ${id}`,
    customLabel: null,
    color: null,
    sortOrder: 0,
    createdAt: 1,
    agentSessionAgent: 'claude'
  } as Tab
}

const IDS = ['a', 'b', 'c', 'd']

function seedApp(open: string): void {
  useAppStore.setState({
    unifiedTabsByWorktree: Object.fromEntries(IDS.map((id) => [WT(id), [chat(id)]])),
    groupsByWorktree: Object.fromEntries(
      IDS.map((id) => [
        WT(id),
        [
          {
            id: `g-${id}`,
            worktreeId: WT(id),
            activeTabId: `agent-session:${id}`,
            tabOrder: [`agent-session:${id}`]
          }
        ]
      ])
    ) as never,
    activeGroupIdByWorktree: Object.fromEntries(IDS.map((id) => [WT(id), `g-${id}`])),
    activeWorktreeId: WT(open),
    activeView: 'terminal',
    persistedUIReady: true
  } as never)
}

/** What the owner does from the sidebar: the app opens another chat. */
function openFromSidebar(id: string): void {
  // The press itself (the layout waits for the owner to act before it treats an open as theirs).
  fireEvent.pointerDown(document.body)
  act(() => useAppStore.setState({ activeWorktreeId: WT(id), activeView: 'terminal' }))
}

const tabLabels = (screen: number): string[] =>
  [...document.querySelectorAll(`[data-layout-tab-row="${screen}"] [role="tab"]`)].map(
    (tab) => `${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}${tab.textContent?.trim()}`
  )

beforeEach(() => {
  localStorage.clear()
  useLayoutStore.setState({ ...defaultLayout() })
  seedApp('a')
})
afterEach(cleanup)

function mount(): void {
  render(
    <TooltipProvider>
      <LayoutFrame>
        <div data-page="" />
      </LayoutFrame>
    </TooltipProvider>
  )
}

describe('screens with chat tabs', () => {
  it('shows the chat someone has open as one tab when layouts were never used (point 10)', () => {
    mount()
    expect(tabLabels(0)).toEqual(['*Chat a'])
    expect(document.querySelector('[data-page]')).not.toBeNull()
  })

  it('a chat opened from anywhere takes the place of the tab in use; no tab is added (point 3)', () => {
    mount()
    openFromSidebar('b')
    expect(tabLabels(0)).toEqual(['*Chat b'])
    openFromSidebar('c')
    expect(tabLabels(0)).toEqual(['*Chat c'])
    // The replaced chats keep their own workspace tabs: nothing was closed.
    expect(Object.values(useAppStore.getState().unifiedTabsByWorktree).flat()).toHaveLength(4)
  })

  it('a chat that is already a tab on any screen is shown there and nothing is replaced (point 2)', () => {
    useLayoutStore.getState().applySnapshot({
      screens: [
        { tabs: [chatRef('a'), chatRef('b')], activeIndex: 0 },
        { tabs: [chatRef('c'), chatRef('d')], activeIndex: 0 }
      ]
    })
    mount()
    openFromSidebar('d')
    expect(tabLabels(0)).toEqual(['*Chat a', 'Chat b'])
    expect(tabLabels(1)).toEqual(['Chat c', '*Chat d'])
    openFromSidebar('b')
    expect(tabLabels(0)).toEqual(['Chat a', '*Chat b'])
    expect(tabLabels(1)).toEqual(['Chat c', '*Chat d'])
  })

  it('the plus adds an empty tab and the next chat pressed in the sidebar fills it (point 5)', () => {
    mount()
    const plus = document.querySelector('[data-layout-add-tab="0"]') as HTMLElement
    fireEvent.click(plus)
    expect(tabLabels(0)).toEqual(['Chat a', '*New tab'])
    expect(document.querySelector('[data-layout-picker]')).not.toBeNull()
    openFromSidebar('b')
    expect(tabLabels(0)).toEqual(['Chat a', '*Chat b'])
  })

  it('draws a chat once: the app view for the screen showing the open chat, the other screen its own', () => {
    useLayoutStore.getState().applySnapshot({
      screens: [
        { tabs: [chatRef('a')], activeIndex: 0 },
        { tabs: [chatRef('c')], activeIndex: 0 }
      ]
    })
    mount()
    expect(document.querySelectorAll('[data-page]')).toHaveLength(1)
    expect(document.querySelectorAll('[data-stub-chat]')).toHaveLength(1)
    expect(document.querySelector('[data-stub-chat]')?.getAttribute('data-stub-chat')).toBe('c')
    // The open chat becomes the one on screen 2: the app view moves there, screen 1 draws its own.
    openFromSidebar('c')
    expect(
      document.querySelector('[data-layout-host]')?.getAttribute('data-layout-host-screen')
    ).toBe('2')
    expect(document.querySelector('[data-stub-chat]')?.getAttribute('data-stub-chat')).toBe('a')
    expect(document.querySelectorAll('[data-stub-chat]')).toHaveLength(1)
  })

  it('closing a tab only takes it out of the layout', () => {
    useLayoutStore.getState().applySnapshot({
      screens: [{ tabs: [chatRef('a'), chatRef('b')], activeIndex: 0 }]
    })
    mount()
    const close = document.querySelector(
      '[data-layout-tab-row="0"] [role="tab"][aria-selected="true"] button'
    ) as HTMLElement
    fireEvent.click(close)
    expect(tabLabels(0)).toEqual(['*Chat b'])
    expect(Object.values(useAppStore.getState().unifiedTabsByWorktree).flat()).toHaveLength(4)
    expect(useAppStore.getState().activeWorktreeId).toBe(WT('b'))
  })

  it('a chat whose workspace has not loaded yet shows as loading, not gone (point 8)', () => {
    useLayoutStore.getState().applySnapshot({
      screens: [
        { tabs: [chatRef('a')], activeIndex: 0 },
        { tabs: [{ worktreeId: 'folder:late', sessionId: 'late', tabId: 't' }], activeIndex: 0 }
      ]
    })
    mount()
    expect(document.querySelector('[data-layout-chat-loading]')).not.toBeNull()
    expect(document.querySelector('[data-layout-remove-tab]')).toBeNull()
  })

  it('names a chat from the agent list while its tab is not here yet, and asks for the tab (point 4)', () => {
    useLayoutChatDirectory
      .getState()
      .setBot(
        'k',
        { id: 'bot-1', name: 'Ada Bot', hostId: 'local', folderWorkspaceId: 'f1' } as never,
        [
          {
            chatId: 'late',
            title: 'Lead 1',
            origin: 'side',
            live: 'idle',
            closed: false,
            agentChat: { role: 'lead', floorName: 'Files page', main: true, name: 'Files page' }
          } as never
        ]
      )
    useLayoutStore.getState().applySnapshot({
      screens: [
        { tabs: [chatRef('a')], activeIndex: 0 },
        { tabs: [{ worktreeId: 'folder:late', sessionId: 'late', tabId: 't' }], activeIndex: 0 }
      ]
    })
    mount()
    expect(tabLabels(1)).toEqual(['*Files page · Lead 1'])
    expect(document.querySelector('[data-layout-chat-loading]')).not.toBeNull()
    expect(document.querySelector('[data-layout-chat-unavailable]')).toBeNull()
    // The tab in use on each screen is what is asked for.
    expect(ensureSpy).toHaveBeenCalled()
    useLayoutChatDirectory.getState().dropBot('k')
  })

  it('a chat that is gone says so, offers Remove, and leaves the other screen working (point 8)', () => {
    useLayoutStore.getState().applySnapshot({
      screens: [
        { tabs: [chatRef('a')], activeIndex: 0 },
        {
          tabs: [{ worktreeId: WT('d'), sessionId: 'gone', tabId: 't' }, chatRef('c')],
          activeIndex: 0
        }
      ]
    })
    mount()
    expect(document.querySelector('[data-layout-chat-unavailable]')).not.toBeNull()
    expect(document.querySelectorAll('[data-page]')).toHaveLength(1)
    fireEvent.click(document.querySelector('[data-layout-remove-tab]') as HTMLElement)
    expect(useLayoutStore.getState().screens[1].tabs).toHaveLength(1)
  })
})

function chatRef(id: string): { worktreeId: string; sessionId: string; tabId: string } {
  return { worktreeId: WT(id), sessionId: id, tabId: `agent-session:${id}` }
}
