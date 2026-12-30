import { assistantFixture } from '../../../shared/bots/assistant-test-fixture'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let dir = ''
vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => dir })
}))

import { assistantInUse } from './assistant-context'
import { assistantTurnHook } from './assistant-turn-hook'
import { assistantSessionHold } from './assistant-hold-host'
import { runWithAssistantGate } from './assistant-start-gate'
import { updateAssistantBook } from './assistant-book'

const explode = () => {
  throw new Error('touched')
}
// A runtime that fails if anything but the bot list is read.
const bare = (bots: unknown[] = [{ name: 'Lead Bot' }]) =>
  assistantFixture<Parameters<typeof runWithAssistantGate>[0]>({
    bots: { list: () => bots },
    getOrchestrationDb: explode
  })

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-inert-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('with the Assistant never turned on, Orca behaves as if it were not built', () => {
  it('is not in use, and the roster of bots is not read for it', async () => {
    const roster = vi.fn(() => [])
    expect(assistantInUse({ bots: { list: roster } })).toBe(false)
    expect(roster).not.toHaveBeenCalled()
  })
  it('no chat or worker gets a hook', async () => {
    expect(await assistantSessionHold(bare(), 'any-chat')).toBeNull()
    expect(
      await assistantSessionHold(bare([{ name: 'Lead Bot', chatSessionId: 'home' }]), 'home')
    ).toBeNull()
  })
  it('a start goes through with exactly its own parameters, no note, no permission change', async () => {
    const start = vi.fn(async () => 'receipt')
    const params = { spec: 'Do it', agent: 'codex' }
    const result = await runWithAssistantGate(
      bare(),
      params,
      assistantFixture({ sessionId: 'x' }),
      explode,
      start
    )
    expect(result).toBe('receipt')
    expect(start).toHaveBeenCalledWith(params, undefined)
  })
  it('a message given to a chat is not even looked at', async () => {
    const hook = assistantTurnHook(bare())
    expect(() => {
      hook.handedOver('chat', {})
      hook.ended?.('chat')
    }).not.toThrow()
  })
})

describe('what makes it in use', () => {
  it('the switch on', async () => {
    writeFileSync(join(dir, 'assistant-chat.json'), JSON.stringify({ enabled: true }))
    expect(assistantInUse(bare())).toBe(true)
  })
  it('the switch was ever touched, also after it went off (a worker may still run)', async () => {
    writeFileSync(join(dir, 'assistant-chat.json'), JSON.stringify({ enabled: false }))
    expect(assistantInUse(bare())).toBe(true)
  })
  it('anything in its book', async () => {
    updateAssistantBook((book) => {
      book.free.push({ dispatchId: 'd', at: 1 })
    })
    expect(assistantInUse(bare())).toBe(true)
  })
})
