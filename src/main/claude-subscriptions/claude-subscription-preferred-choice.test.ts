import { describe, expect, it, vi } from 'vitest'
import type { ClaudeSubscriptionStatus } from '../../shared/claude-subscriptions/claude-subscription-status'
import type { ClaudeSubscriptionCredential } from './claude-subscription-broker-client'
import { ClaudeSubscriptionPreferredChoice } from './claude-subscription-preferred-choice'
import type {
  ClaudeSubscriptionPreferredClient,
  ClaudeSubscriptionPreferredSave
} from './claude-subscription-preferred'

const SUB = '00000000-0000-4000-8000-0000000000bb'

const signIn = (id = 'sign-in-1'): ClaudeSubscriptionCredential => ({
  id,
  cookie: 'crm_token=MADEUP',
  crmUrl: 'http://127.0.0.1:1',
  serviceUrl: 'https://service.example.test',
  displayName: 'person',
  userId: '00000000-0000-4000-8000-0000000000aa'
})

const status = (preferred: string | null): ClaudeSubscriptionStatus => ({
  signedIn: true,
  source: 'crm',
  username: 'person',
  allowed: true,
  preferred,
  canChoose: null,
  subscriptions: [],
  chat: null,
  problem: null
})

function setup(admin: boolean | null, save: ClaudeSubscriptionPreferredSave = 'saved') {
  let now = 1_000_000
  let credential: ClaudeSubscriptionCredential | null = signIn()
  let preferred: string | null = null
  const client = {
    administrator: vi.fn(async () => admin),
    save: vi.fn(async (_credential: ClaudeSubscriptionCredential, id: string | null) => {
      if (save === 'saved') {
        preferred = id
      }
      return save
    })
  } satisfies ClaudeSubscriptionPreferredClient
  const read = vi.fn(async (_chatId: string | undefined, _fresh: boolean) => ({
    ...status(preferred),
    signedIn: credential !== null
  }))
  const choice = new ClaudeSubscriptionPreferredChoice({
    client,
    credential: () => credential,
    status: read,
    now: () => now
  })
  return {
    choice,
    client,
    read,
    advance: (ms: number) => (now += ms),
    setSignIn: (next: ClaudeSubscriptionCredential | null) => (credential = next)
  }
}

describe('the person’s choice of subscription', () => {
  it('shows the choice the service reports, and says nothing about who may choose unless asked', async () => {
    const test = setup(true)
    expect(await test.choice.status(undefined, false, false)).toMatchObject({
      preferred: null,
      canChoose: null
    })
    expect(test.client.administrator).not.toHaveBeenCalled()
  })

  it('asks the CRM who the administrator is only when the page asks, and keeps the answer for a while', async () => {
    const test = setup(false)
    expect((await test.choice.status(undefined, false, true)).canChoose).toBe(false)
    expect((await test.choice.status(undefined, false, true)).canChoose).toBe(false)
    expect(test.client.administrator).toHaveBeenCalledTimes(1)
    test.advance(6 * 60_000)
    await test.choice.status(undefined, false, true)
    expect(test.client.administrator).toHaveBeenCalledTimes(2)
    // Refresh asks again at once.
    await test.choice.status(undefined, true, true)
    expect(test.client.administrator).toHaveBeenCalledTimes(3)
  })

  it('does not say who may choose when the CRM cannot tell, and asks again next time', async () => {
    const test = setup(null)
    expect((await test.choice.status(undefined, false, true)).canChoose).toBeNull()
    await test.choice.status(undefined, false, true)
    expect(test.client.administrator).toHaveBeenCalledTimes(2)
  })

  it('asks again for another sign-in', async () => {
    const test = setup(true)
    await test.choice.status(undefined, false, true)
    test.setSignIn(signIn('sign-in-2'))
    await test.choice.status(undefined, false, true)
    expect(test.client.administrator).toHaveBeenCalledTimes(2)
  })

  it('says nothing about choosing without a sign-in', async () => {
    const test = setup(true)
    test.setSignIn(null)
    expect((await test.choice.status(undefined, false, true)).canChoose).toBeNull()
    expect(test.client.administrator).not.toHaveBeenCalled()
  })

  it('saves the choice for the administrator, then reads the service fresh', async () => {
    const test = setup(true)
    const answer = await test.choice.set(SUB)
    expect(test.client.save).toHaveBeenCalledWith(signIn(), SUB)
    expect(answer.result).toBe('saved')
    expect(answer.status.preferred).toBe(SUB)
    expect(answer.status.canChoose).toBe(true)
    expect(test.read).toHaveBeenLastCalledWith(undefined, true)
  })

  it('saves Automatic as null', async () => {
    const test = setup(true)
    await test.choice.set(SUB)
    expect((await test.choice.set(null)).status.preferred).toBeNull()
    expect(test.client.save).toHaveBeenLastCalledWith(signIn(), null)
  })

  it('sends nothing for someone the CRM does not call its administrator', async () => {
    const test = setup(false)
    const answer = await test.choice.set(SUB)
    expect(answer.result).toBe('not-administrator')
    expect(answer.status.canChoose).toBe(false)
    expect(test.client.save).not.toHaveBeenCalled()
  })

  it('remembers a refusal from the CRM, and does not send the same request again', async () => {
    const test = setup(null, 'not-administrator')
    expect((await test.choice.set(SUB)).result).toBe('not-administrator')
    expect(test.client.save).toHaveBeenCalledTimes(1)
    const again = await test.choice.set(null)
    expect(again.result).toBe('not-administrator')
    expect(again.status.canChoose).toBe(false)
    expect(test.client.save).toHaveBeenCalledTimes(1)
  })

  it('reports a failed save and leaves the choice as it was', async () => {
    const test = setup(true, 'failed')
    const answer = await test.choice.set(SUB)
    expect(answer.result).toBe('failed')
    expect(answer.status.preferred).toBeNull()
  })

  it('changes nothing without a CRM sign-in', async () => {
    const test = setup(true)
    test.setSignIn(null)
    expect((await test.choice.set(SUB)).result).toBe('failed')
    expect(test.client.save).not.toHaveBeenCalled()
    expect(test.client.administrator).not.toHaveBeenCalled()
  })
})
