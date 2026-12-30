vi.mock('../../bots/assistant/assistant-in-use', () => ({ assistantInUse: () => true }))
import { describe, expect, it, vi } from 'vitest'
import { ASSISTANT_RPC_METHODS } from '../../../shared/bots/bot-assistant'
import { assertAssistantMayCall } from './assistant-rpc-guard'

const runtime = {
  bots: {
    list: () => [{ assistantChat: { sessionId: 'assistant-1', folderWorkspaceId: 'f' } }, {}]
  }
}
const from = (agentSessionId: string) => ({
  orchestrationCompatibilityEvidence: { agentSessionId }
})

describe('the host holds the Assistant to its tool list', () => {
  it('refuses any other method from the Assistant session, however it is named', () => {
    for (const method of [
      'agent.send',
      'terminal.send',
      'orchestration.workerRelease',
      'bots.update',
      'fs.writeFile'
    ]) {
      expect(() =>
        assertAssistantMayCall(runtime, { method, ...from('assistant-1') }, undefined)
      ).toThrow(/only answer, look up/)
      expect(() =>
        assertAssistantMayCall(runtime, { method }, undefined, { callerSessionId: 'assistant-1' })
      ).toThrow(/only answer, look up/)
    }
  })

  it('lets its own methods through', () => {
    for (const method of ASSISTANT_RPC_METHODS) {
      expect(() =>
        assertAssistantMayCall(runtime, { method, ...from('assistant-1') }, undefined)
      ).not.toThrow()
    }
  })

  it('leaves every other chat alone', () => {
    expect(() =>
      assertAssistantMayCall(runtime, { method: 'agent.send', ...from('home-1') }, undefined)
    ).not.toThrow()
    expect(() => assertAssistantMayCall(runtime, { method: 'agent.send' }, undefined)).not.toThrow()
    expect(() =>
      assertAssistantMayCall({}, { method: 'agent.send', ...from('assistant-1') }, undefined)
    ).not.toThrow()
  })

  it('does not apply to a paired device, which is not the chat', () => {
    expect(() =>
      assertAssistantMayCall(runtime, { method: 'agent.send', ...from('assistant-1') }, 'device-1')
    ).not.toThrow()
  })
})
