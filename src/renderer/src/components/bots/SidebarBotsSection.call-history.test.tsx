// @vitest-environment happy-dom
// The Call Lead Bot button left the sidebar; past calls stay reachable from the section's header.
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getDefaultSettings } from '../../../../shared/orca-profiles/constants'
import { mascotAvatar } from '../../../../shared/bot-avatar'
import type { Bot } from '../../../../shared/bot-types'
import { ConfirmationDialogContext } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAppStore } from '@/store'
import type * as ChatVoiceService from '@/components/chat-voice/chat-voice-service'
import type * as BotCatalog from '@/lib/bot-catalog'
import { SidebarBotsSection } from './SidebarBotsSection'

const lead: Bot = {
  id: 'captain',
  name: 'Captain',
  hostId: 'local',
  folder: 'captain',
  folderWorkspaceId: 'fw-captain',
  agent: 'claude',
  avatar: mascotAvatar('A1'),
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: 'chat-captain',
  sidebarOrder: 0,
  createdAt: 1,
  updatedAt: 1
}

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({
  callRuntimeRpc: (_target: unknown, method: string) =>
    Promise.resolve(method === 'bots.list' ? { bots: [lead], threadReplies: true } : { groups: [] })
}))

// Voice answered "not served": the case where the old sidebar still showed its call button.
vi.mock('@/components/chat-voice/chat-voice-service', async (importOriginal) => ({
  ...(await importOriginal<typeof ChatVoiceService>()),
  useChatVoiceServed: () => false,
  useChatVoiceAvailable: () => false
}))

vi.mock('@/lib/bot-catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof BotCatalog>()),
  useBots: () => [lead],
  useBotHomeWorkspaces: () => [
    {
      id: 'fw-captain',
      projectGroupId: 'bots',
      name: 'Captain',
      folderPath: '/bots/captain',
      linkedTask: null,
      comment: '',
      isArchived: false,
      isUnread: false,
      isPinned: false,
      sortOrder: 0,
      createdAt: 1,
      lastActivityAt: 1
    }
  ]
}))

const decline = async (): Promise<boolean> => false

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  useAppStore.setState({ settings: getDefaultSettings('/fixture') })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('keeps past calls as an icon in the header and offers no call button above the agents', async () => {
  render(
    <ConfirmationDialogContext.Provider value={decline}>
      <TooltipProvider>
        <SidebarBotsSection onOpenBot={() => {}} />
      </TooltipProvider>
    </ConfirmationDialogContext.Provider>
  )
  await act(async () => {})

  const history = screen.getByRole('button', { name: 'Voice call history' })
  expect(history.closest('[data-section-actions]')).not.toBeNull()
  expect(screen.queryByRole('button', { name: /^Call / })).toBeNull()
  expect(screen.queryByRole('button', { name: /Lead Bot unavailable/ })).toBeNull()
})
