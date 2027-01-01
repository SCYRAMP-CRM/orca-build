// After a restart the sign-in waits for the CRM's yes. Whether that comes quickly, late or hours later, the
// chat's own message goes out once, and a held carry-on is left to its hold. A made-up chat host and CRM.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AGENT_SESSION_RESTART_WORK_CONTINUATION_MESSAGE } from '../../shared/agent-session/lifecycle/stopping/agent-session-restart-continuation'
import { heldRestartContinuationsFor } from '../runtime/agent-session/lifecycle/structured-agent-session-held-continuation'
import { createSessionEnding } from '../runtime/rpc/transports/websocket/local-entry/local-entry-session-end'
import { ClaudeChatSubscriptions, type ClaudeSubscriptionHost } from './claude-chat-subscriptions'
import type { ClaudeSubscriptionBrokerClient } from './claude-subscription-broker-client'
import { claudeSubscriptionHostActions } from './claude-subscription-host-actions'

const OWN = 'the message the person typed'
const CARRY = AGENT_SESSION_RESTART_WORK_CONTINUATION_MESSAGE
const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** Every message that reached the chat's agent. */
const delivered: string[] = []
let stateDirectory = ''

vi.mock('../native-chat/agent-session-wire/host/structured-agent-session-registry', () => ({
  getStructuredAgentSessionHost: () => ({
    deps: { store: {}, journalDatabase: { stateDirectory } },
    journalReads: async () => ({
      submission: async () => ({ dispatchState: 'rejected' }),
      submissionBody: async (id: string) => ({
        kind: 'message',
        role: 'user',
        blocks: [{ type: 'text', text: id }]
      })
    }),
    send: async (_caller: unknown, mutation: { body: { blocks: { text: string }[] } }) => {
      delivered.push(mutation.body.blocks[0]!.text)
    }
  })
}))

vi.mock('../native-chat/agent-session-wire/host/structured-agent-session-provider-child', () => ({
  structuredAgentSessionConversationFence: () => 1
}))

const credential = {
  id: 'sign-in-1',
  cookie: 'crm_token=MADEUP',
  crmUrl: 'https://crm.example.test',
  serviceUrl: 'https://service.example.test',
  displayName: 'person'
}

/** A server just restarted: one chat, cut while working, its carry-on held, and a sign-in not yet confirmed. */
async function restarted() {
  let signedIn = false
  const chats = new ClaudeChatSubscriptions({
    owner: () =>
      signedIn ? { credential, waiting: false } : { credential: null, waiting: true, setUp: true },
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double; only the members given here are used.
    broker: {
      access: async () => ({
        ok: true,
        value: { allowed: true, preferred: null, subscriptions: [] }
      }),
      lease: async () => ({
        ok: true,
        value: { leaseId: 'lease-1', subscription: { id: 'one', name: 'one' }, token: 'MADEUP' }
      }),
      release: async () => ({ ok: true, value: true }),
      report: async () => ({ ok: true, value: { action: 'continue' } })
    } as unknown as ClaudeSubscriptionBrokerClient,
    forgetPass: () => {},
    events: () => ({ keepOpen: () => {}, resume: () => {}, close: () => {} }),
    now: Date.now,
    computer: () => 'pc'
  })
  const resend = vi.fn(claudeSubscriptionHostActions(() => true).resend!)
  const host = {
    coverage: () => 'covered' as const,
    isReplying: () => false,
    releaseIdleAgent: async () => {},
    stopAgent: async () => {},
    usageLimitCut: async () => null,
    continueReply: async () => {},
    pendingSends: async () => [CARRY, OWN],
    resend
  } satisfies ClaudeSubscriptionHost
  chats.bindHost(host)
  await heldRestartContinuationsFor({
    stateDirectory,
    signedIn: async () => false,
    wanted: () => true,
    continueChats: async () => [],
    startsOf: () => 0,
    tellNotCarriedOn: async () => {}
  }).hold(['chat'])

  /** The start the message asks for: delivered by it, or refused with the reason the chat shows. */
  const send = async (): Promise<void> => {
    if (await chats.tokenForLaunch('chat', async () => 'yes')) {
      delivered.push(OWN)
    } else {
      await chats.noLoginCause('chat')
    }
  }

  return {
    chats,
    resend,
    send,
    confirm: () => {
      signedIn = true
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  delivered.length = 0
  stateDirectory = mkdtempSync(join(tmpdir(), 'orca-resend-'))
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  rmSync(stateDirectory, { recursive: true, force: true })
})

describe("the chat's own message after a restart", () => {
  it('goes out once with the start when the CRM is quick', async () => {
    const test = await restarted()
    const sent = test.send()
    await vi.advanceTimersByTimeAsync(2000)
    test.confirm()
    await vi.advanceTimersByTimeAsync(1000)
    await sent
    await vi.advanceTimersByTimeAsync(HOUR)
    expect(delivered).toEqual([OWN])
    expect(test.resend).not.toHaveBeenCalled()
  })

  it('is sent again once when the CRM takes more than 30 seconds', async () => {
    const test = await restarted()
    const sent = test.send()
    await vi.advanceTimersByTimeAsync(31_000)
    await sent
    expect(delivered).toEqual([])
    await vi.advanceTimersByTimeAsync(14_000)
    test.confirm()
    await vi.advanceTimersByTimeAsync(MINUTE)
    expect(delivered).toEqual([OWN])
    await vi.advanceTimersByTimeAsync(HOUR)
    expect(delivered).toEqual([OWN])
  })

  it('is sent again once when the CRM is away for hours and the sign-in was never held', async () => {
    const test = await restarted()
    const sent = test.send()
    await vi.advanceTimersByTimeAsync(3 * HOUR)
    await sent
    expect(delivered).toEqual([])
    test.confirm()
    await vi.advanceTimersByTimeAsync(5 * MINUTE)
    expect(delivered).toEqual([OWN])
    await vi.advanceTimersByTimeAsync(HOUR)
    expect(delivered).toEqual([OWN])
  })

  // The grace time is an hour unless set longer. Item 354 part c keeps the list through a hold:
  // with it, this message is sent once, and the last line here becomes [OWN].
  it('is not sent again today once the sign-in has been held for the outage', async () => {
    const test = await restarted()
    const ending = createSessionEnding({
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double; only the members given here are used.
      config: async () => ({ crmUrl: credential.crmUrl }) as never,
      store: () =>
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double; only the members given here are used.
        ({
          all: () => [{ hash: credential.id, session: { deviceIds: [] }, cookie: 'crm_token=X' }],
          update: async () => {}
        }) as never,
      isOwner: async () => true,
      runtime: () => null,
      now: Date.now,
      log: () => {}
    })
    ending.onSessionEnded((ended) => void test.chats.signInEnded(ended))
    const sent = test.send()
    await vi.advanceTimersByTimeAsync(HOUR)
    await sent
    await ending.holdSession(credential.id)
    await vi.advanceTimersByTimeAsync(2 * HOUR)
    test.confirm()
    await vi.advanceTimersByTimeAsync(HOUR)
    expect(delivered).toEqual([])
  })
})
