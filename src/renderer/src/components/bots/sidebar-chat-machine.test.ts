import { describe, expect, it, vi } from 'vitest'
import { resolveChatPlacement } from './sidebar-chat-machine'

vi.mock('@/store', () => ({ useAppStore: vi.fn() }))
vi.mock('@/components/sidebar/other-computers/chat-names-store', () => ({
  useThisComputerName: vi.fn()
}))

const emptyCatalog: Parameters<typeof resolveChatPlacement>[0] = {
  folderWorkspaces: [],
  repos: [],
  projectGroups: [],
  runtimeEnvironments: [],
  runtimeStatusByEnvironmentId: new Map()
}

describe('machine badges for stored chat rows', () => {
  it('uses the verified chat registry host for a numbered Home absent from the visible catalog', () => {
    expect(resolveChatPlacement(emptyCatalog, 'home-2', 'Office PC', 'local')).toEqual({
      hostId: 'local',
      machine: 'Office PC'
    })
  })

  it('keeps the badge empty when the chat and workspace have no verified placement', () => {
    expect(resolveChatPlacement(emptyCatalog, 'unplaced-chat', 'Office PC')).toBeNull()
  })
})
