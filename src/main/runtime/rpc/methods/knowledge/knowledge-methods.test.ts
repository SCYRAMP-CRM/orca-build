import { describe, expect, it, vi } from 'vitest'
import type { RpcContext } from '../../core'

const call = vi.hoisted(() => vi.fn(async () => ({ hits: [] })))
const access = vi.hoisted(() => vi.fn(() => ({ kind: 'everyone' })))
vi.mock('../../../../knowledge/knowledge', () => ({ knowledgeEngine: { call } }))
vi.mock('../bots-items-caller', () => ({ itemsAccess: access }))

import { KNOWLEDGE_METHODS } from './knowledge-methods'

const as = (caller: unknown): RpcContext => ({ caller }) as RpcContext
const bot = as({ kind: 'local-cli' })
const screen = as({ kind: 'paired-device', deviceId: 'd' })
const run = (method: string, context: RpcContext, params = {}) =>
  (async () => KNOWLEDGE_METHODS[0]!.handler({ method, params }, context))()

describe('knowledge.call', () => {
  it('is never shared with a teammate', () => {
    expect(KNOWLEDGE_METHODS[0]!.share).toBe('not-shared')
  })

  it('says who asks from the connection, whatever the call claims', async () => {
    await run('node.add', screen, { who: 'crm:x' })
    expect(call).toHaveBeenLastCalledWith({ who: 'owner', how: 'screen' }, 'node.add', {
      who: 'crm:x'
    })
    await run('search', bot)
    expect(call).toHaveBeenLastCalledWith({ who: 'owner', how: 'bot' }, 'search', {})
  })

  it('lets a bot look up and suggest, and nothing more', async () => {
    call.mockClear()
    for (const method of [
      'node.add',
      'node.move',
      'fact.add',
      'access.grant',
      'export',
      'file.read',
      'undo'
    ]) {
      await expect(run(method, bot)).rejects.toMatchObject({ code: 'forbidden' })
    }
    expect(call).not.toHaveBeenCalled()
  })

  it('refuses a chat that also works for other people', async () => {
    access.mockReturnValueOnce({ kind: 'people' })
    await expect(run('search', bot)).rejects.toMatchObject({ code: 'forbidden' })
  })
})
