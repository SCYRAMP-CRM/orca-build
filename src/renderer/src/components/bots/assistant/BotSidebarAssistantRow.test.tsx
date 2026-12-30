// @vitest-environment happy-dom
// The fixed Assistant row under Lead Bot: when it shows, what one press does, and the Home rows' marks.
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAppStore } from '@/store'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { mascotAvatar } from '../../../../../shared/bot-avatar'
import type { Bot } from '../../../../../shared/bot-types'
import { BotSidebarEntry } from '../BotSidebarEntry'

const host = vi.hoisted(() => {
  const calls: { method: string; params: unknown }[] = []
  const bots: unknown[] = []
  const state: { assistant?: unknown; openError: Error | null } = { openError: null }
  return Object.assign(state, {
    enabled: true,
    calls,
    bots,
    open: vi.fn(async () => true),
    toast: vi.fn()
  })
})

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', async (actual) => ({
  ...(await actual<Record<string, unknown>>()),
  callRuntimeRpc: async (_target: unknown, method: string, params: { enabled?: boolean }) => {
    host.calls.push({ method, params })
    if (method === 'bots.assistant.settings') {
      host.enabled = params.enabled ?? host.enabled
      return { enabled: host.enabled, maxWorkers: 10, livePlaces: [], holdTestFolders: [] }
    }
    if (method === 'bots.list') {
      return { bots: host.bots }
    }
    if (method === 'bots.assistantChat') {
      if (host.openError) {
        throw host.openError
      }
      return { sessionId: 'as-session', folderWorkspaceId: 'fw-assistant' }
    }
    return {}
  }
}))
vi.mock('../bot-chat-tree-access', () => ({
  readBotEntry: async () => ({
    result: {
      chats: [
        {
          chatId: 'home',
          title: 'Home',
          origin: 'home',
          live: 'idle',
          lastActiveAt: 1,
          unread: false,
          closed: false,
          running: [],
          runningTotal: 0,
          finished: [],
          finishedTotal: 0,
          failedTotal: 0
        }
      ],
      workspaceChats: {},
      ...(host.assistant ? { assistant: host.assistant } : {})
    },
    authority: { kind: 'local' }
  })
}))
vi.mock('../bot-floor-chat-open', () => ({ openBotChatTabIn: host.open }))
vi.mock('sonner', () => ({ toast: { error: host.toast } }))
// Stand-ins for the rows around it: only the Assistant row and its place are under test.
vi.mock('../BotRow', () => ({ BotRow: () => <span /> }))
vi.mock('../BotSidebarChats', () => ({
  BOT_CHAT_ROW_CLASS: 'row',
  BotSidebarChats: () => <div data-home>Home 1</div>
}))
vi.mock('../BotQuickButton', () => ({ BotQuickButton: () => <div data-quick>Quick</div> }))
vi.mock('../BotCreateFloorButton', () => ({ BotCreateFloorButton: () => null }))
vi.mock('@/components/sidebar/SidebarOrder', () => ({
  WithOrderGrip: ({ children }: { children: React.ReactNode }) => <>{children}</>
}))

const LEAD: Bot = {
  id: 'lead',
  name: 'Lead Bot',
  hostId: 'local',
  folder: 'lead',
  folderWorkspaceId: 'fw-lead',
  agent: 'claude',
  avatar: mascotAvatar('F1'),
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: 'home',
  sidebarOrder: 0,
  createdAt: 1,
  updatedAt: 1,
  assistantChat: { sessionId: 'as-session', folderWorkspaceId: 'fw-assistant' }
}
const home = makeFolderWorkspace({ id: 'fw-lead', name: 'Lead Bot' })

beforeEach(() => {
  host.enabled = true
  host.calls = []
  host.bots = [LEAD]
  host.assistant = undefined
  host.openError = null
  host.open.mockClear()
  host.toast.mockClear()
  useAppStore.setState({
    collapsedGroups: new Set<string>(),
    acknowledgedAgentsByPaneKey: {},
    activeView: 'terminal',
    activeWorkspaceKey: null,
    activeWorktreeId: null,
    groupsByWorktree: {},
    activeGroupIdByWorktree: {},
    unifiedTabsByWorktree: {}
  })
})
afterEach(cleanup)

const settle = (): Promise<void> =>
  act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))

async function show(bot: Bot = LEAD) {
  const view = render(
    <TooltipProvider>
      <BotSidebarEntry bot={bot} home={home} isActive={false} onOpen={() => {}} />
    </TooltipProvider>
  )
  await settle()
  await settle()
  return {
    ...view,
    row: (): HTMLElement | null => view.container.querySelector('[data-bot-sidebar-assistant]'),
    order: (): string[] =>
      [
        ...view.container.querySelectorAll('[data-bot-sidebar-assistant],[data-quick],[data-home]')
      ].map((node) => node.textContent?.replace(/\d+\w$/, '') ?? '')
  }
}

it('shows Assistant first under Lead Bot, above Home 1, while the switch is on', async () => {
  const view = await show()
  expect(view.order()).toEqual(['Assistant', 'Quick', 'Home 1'])
})

it('shows nothing with the switch off', async () => {
  host.enabled = false
  const view = await show()
  expect(view.row()).toBeNull()
  expect(view.order()).toEqual(['Quick', 'Home 1'])
})

it('appears and goes at once when the switch is changed', async () => {
  host.enabled = false
  const view = await show()
  for (const enabled of [true, false]) {
    host.enabled = enabled
    await act(async () => void window.dispatchEvent(new Event('orca-assistant-settings-changed')))
    await settle()
    expect(view.row() !== null).toBe(enabled)
  }
})

it.each([
  [
    'a Lead Bot someone else shared',
    { shareViewer: { accountId: 'acct-a', ownerName: 'Jin', teammates: [] } }
  ],
  ['any other bot', { name: 'Sales Bot' }]
])('adds no row and reads no switch for %s', async (_name, change) => {
  const view = await show({ ...LEAD, ...change })
  expect(view.row()).toBeNull()
  expect(host.calls.filter((call) => call.method.startsWith('bots.assistant'))).toEqual([])
})

it('opens the Assistant chat on one press, once however often it is pressed meanwhile', async () => {
  const view = await show()
  fireEvent.click(view.row()!)
  fireEvent.click(view.row()!)
  await settle()
  expect(host.calls.filter((call) => call.method === 'bots.assistantChat')).toEqual([
    { method: 'bots.assistantChat', params: { botId: 'lead' } }
  ])
  expect(host.open.mock.calls).toEqual([[LEAD, 'as-session', 'fw-assistant']])
  expect(host.toast).not.toHaveBeenCalled()
})

it('opens with the keyboard too', async () => {
  const view = await show()
  fireEvent.keyDown(view.row()!, { key: 'Enter' })
  await settle()
  expect(host.open).toHaveBeenCalledTimes(1)
})

it.each([
  ['Lead Bot is paused.', { paused: true }],
  ['Lead Bot does not run on Claude.', { agent: 'codex' as const }]
])('says in one line why it cannot open: %s', async (reason, change) => {
  const bot: Bot = { ...LEAD, ...change }
  host.bots = [bot]
  const view = await show(bot)
  fireEvent.click(view.row()!)
  await settle()
  expect(host.open).not.toHaveBeenCalled()
  expect(host.toast.mock.calls).toEqual([[`The Assistant could not open. ${reason}`]])
})

it("says the host's own reason when opening fails, and can be pressed again", async () => {
  host.openError = new Error('The chat did not start.')
  const view = await show()
  fireEvent.click(view.row()!)
  await settle()
  expect(host.toast.mock.calls).toEqual([['The Assistant could not open. The chat did not start.']])
  host.openError = null
  fireEvent.click(view.row()!)
  await settle()
  expect(host.open).toHaveBeenCalledTimes(1)
})

const marks = { chatId: 'as-session', live: 'idle', lastActiveAt: 1, unread: false }
const name = (row: HTMLElement) => row.querySelector('span.truncate')!

it('marks the Assistant working as a Home row is', async () => {
  host.assistant = { ...marks, live: 'replying' }
  const view = await show()
  expect(view.row()!.getAttribute('aria-label')).toBe('Assistant · Replying')
})

it('is bold while its finished reply is unread, and plain once read', async () => {
  host.assistant = { ...marks, turnDone: { paneKey: 'as-pane', at: 100 }, unread: true }
  const view = await show()
  expect(name(view.row()!).className).toContain('font-semibold')
  await act(async () => useAppStore.setState({ acknowledgedAgentsByPaneKey: { 'as-pane': 200 } }))
  expect(name(view.row()!).className).not.toContain('font-semibold')
})

it('is the current row while its chat is in front', async () => {
  const view = await show()
  expect(view.row()!.hasAttribute('aria-current')).toBe(false)
  const key = 'folder:fw-assistant'
  await act(async () =>
    useAppStore.setState({
      activeWorkspaceKey: key,
      groupsByWorktree: {
        [key]: [{ id: 'g', worktreeId: key, activeTabId: 't', tabOrder: ['t'] }]
      },
      activeGroupIdByWorktree: { [key]: 'g' },
      unifiedTabsByWorktree: {
        [key]: [
          {
            id: 't',
            worktreeId: key,
            groupId: 'g',
            contentType: 'agent-session',
            entityId: 'as-session',
            label: 'Assistant',
            customLabel: null,
            color: null,
            sortOrder: 0,
            createdAt: 1
          }
        ]
      }
    })
  )
  expect(view.row()!.getAttribute('aria-current')).toBe('true')
})
