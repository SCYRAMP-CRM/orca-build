import { describe, expect, it, vi } from 'vitest'
import { denyRpcMethodForCaller } from '../../callers/rpc-caller-scope'
import type { RpcContext } from '../../core'
import { ACCOUNTS_PAGE_METHODS } from './accounts-page-methods'

vi.mock('../../../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => 'no-such-folder' })
}))

const status = ACCOUNTS_PAGE_METHODS.find((method) => method.name === 'accountsPage.status')!

const call = (context: Partial<RpcContext>): Promise<unknown> =>
  Promise.resolve().then(() => status.handler(undefined as never, context as RpcContext))

describe('who may read the accounts page', () => {
  it('answers the owner', async () => {
    await expect(call({ caller: { kind: 'desktop' } })).resolves.toEqual({ configured: false })
  })

  it('refuses an agent CLI', async () => {
    await expect(call({ caller: { kind: 'local-cli' } })).rejects.toThrow('Only the owner')
    await expect(
      call({ caller: { kind: 'paired-device', deviceId: 'd', agent: true } })
    ).rejects.toThrow('Only the owner')
  })

  it('is not offered to phones or teammates', () => {
    for (const method of ACCOUNTS_PAGE_METHODS) {
      for (const scope of [
        { kind: 'mobile' as const },
        { kind: 'bot-share' as const, botId: 'b', accountId: 'a' },
        { kind: 'bot-share' as const, botId: 'b', accountId: 'a', workspaceTier: true as const }
      ]) {
        expect(
          denyRpcMethodForCaller(scope, method.name, method.permission, method.share)
        ).toBeTruthy()
      }
    }
  })
})
