import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { assistantFixture } from '../../../shared/bots/assistant-test-fixture'

const userData = mkdtempSync(join(tmpdir(), 'assistant-tool-key-'))
vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => userData }),
  hasAppEnvironment: () => true
}))

import { BOT_ASSISTANT_METHODS } from '../../runtime/rpc/methods/bots-assistant'
import { assistantToolKeyHolds, mintAssistantToolKey } from './assistant-tool-key'

afterAll(() => rmSync(userData, { recursive: true, force: true }))

const tool = BOT_ASSISTANT_METHODS.find((method) => method.name === 'bots.assistant.tool')!
const runtime = {
  bots: {
    assertEnabled: () => {},
    list: () => [{ assistantChat: { sessionId: 'assistant' } }]
  }
}
const call = (from: string | undefined, named: string, extra: object = {}) =>
  Promise.resolve().then(() =>
    tool.handler(
      assistantFixture({
        callerSessionId: named,
        operation: 'chat_access',
        chats: 'all',
        access: 'full'
      }),
      assistantFixture({
        runtime,
        caller: { kind: 'local-cli' },
        ...(from ? { orchestrationCaller: { sessionId: from } } : {}),
        ...extra
      })
    )
  )

describe('who reaches the access tool', () => {
  it.each(['another-chat', 'a-worker', 'another-bot-home'])('refuses %s', async (from) => {
    await expect(call(from, from)).rejects.toThrow('Only the Assistant chat calls this.')
    // Naming the Assistant in the call does not make the caller it.
    await expect(call(from, 'assistant')).rejects.toThrow('Only the Assistant chat calls this.')
  })

  it('refuses a paired computer and a caller with no chat', async () => {
    await expect(call('assistant', 'assistant', { pairedDeviceId: 'd' })).rejects.toThrow(
      'Only the Assistant chat calls this.'
    )
    await expect(call(undefined, 'assistant')).rejects.toThrow(
      'Only the Assistant chat calls this.'
    )
  })

  it('refuses a script that only took the Assistant’s id: it has no key', async () => {
    await expect(call('assistant', 'assistant')).rejects.toThrow(
      'Only the Assistant chat’s own tool'
    )
  })
})

describe('the tool server’s key', () => {
  it('holds for its own chat only, after a restart too, and only its fingerprint is saved', async () => {
    const key = await mintAssistantToolKey('assistant')
    vi.resetModules()
    const restarted = await import('./assistant-tool-key')
    expect(await restarted.assistantToolKeyHolds('assistant', key)).toBe(true)
    expect(await restarted.assistantToolKeyHolds('another-chat', key)).toBe(false)
    expect(await restarted.assistantToolKeyHolds('assistant', undefined)).toBe(false)
    expect(readFileSync(join(userData, 'assistant-tool-keys.json'), 'utf8')).not.toContain(key)
  })

  it('keeps the last four of a chat, so a server not yet replaced still works', async () => {
    const keys: string[] = []
    for (let index = 0; index < 5; index += 1) {
      keys.push(await mintAssistantToolKey('many'))
    }
    expect(await assistantToolKeyHolds('many', keys[0])).toBe(false)
    expect(await assistantToolKeyHolds('many', keys[1])).toBe(true)
    expect(await assistantToolKeyHolds('many', keys[4])).toBe(true)
  })
})
