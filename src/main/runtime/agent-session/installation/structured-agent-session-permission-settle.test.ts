// The saved modes are settled before there is a chat host, so no chat can start or resume first.
import { expect, it, vi } from 'vitest'
import { assistantFixture } from '../../../../shared/bots/assistant-test-fixture'

const order: string[] = []
vi.mock('../records/agent-session-record-store-slot', () => ({
  openAgentSessionRecordStoreOnce: async () => ({ store: { name: 'records' } }),
  retireAgentSessionRecordStore: async () => {},
  describeAgentSessionRecordStoreOpenStage: undefined
}))
vi.mock('../model-catalog/structured-agent-model-catalog-wiring', () => ({
  ensureStructuredAgentModelCatalogOwner: async () => ({}),
  stopStructuredAgentModelCatalogOwner: async () => {}
}))
vi.mock('../../../native-chat/conversation-files/native-chat-scratch-folder-migration', () => ({
  migrateLegacyNativeChatVisualsFolders: async () => {}
}))
vi.mock('./structured-agent-session-host-assembly', () => ({
  installOnJournal: async () => {
    order.push('host built')
    return { host: {} }
  }
}))

import { getStructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { ensureStructuredAgentSessionHost } from './structured-agent-session-runtime'

it('waits for the settling before it builds the host', async () => {
  let release = (): void => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  const entered = vi.fn()
  const deps = {
    resolveClaudeAuthPolicy: () => null,
    resolveLaunchArgs: () => null,
    logger: { warn: () => {}, error: () => {} },
    settleSavedPermissionModes: async (store: unknown) => {
      expect(store).toEqual({ name: 'records' })
      expect(getStructuredAgentSessionHost()).toBeNull()
      entered()
      await released
      order.push('modes settled')
    }
  }
  // The install is mocked past what else it would read.
  const installed = ensureStructuredAgentSessionHost(assistantFixture(deps))
  await vi.waitFor(() => expect(entered).toHaveBeenCalled())
  expect(order).toEqual([])
  release()
  await installed
  expect(order).toEqual(['modes settled', 'host built'])
})
