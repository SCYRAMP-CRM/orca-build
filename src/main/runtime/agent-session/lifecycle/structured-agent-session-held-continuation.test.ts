import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SUBSCRIPTION_FAILURE_COPY } from '../../../../shared/agent-session/failures/agent-session-subscription-failure-copy'
import type { StructuredAgentSessionContinuationOutcome } from '../../../native-chat/agent-session-wire/recovery/structured-agent-session-restart-continuation'
import { AGENT_SESSION_RESTART_WORK_CONTINUATION_MESSAGE } from '../../../../shared/agent-session/lifecycle/stopping/agent-session-restart-continuation'
import {
  HeldRestartContinuations,
  heldRestartContinuationsFor,
  isHeldRestartCarryOn,
  isSignedOutRefusal
} from './structured-agent-session-held-continuation'
import { structuredAgentSessionLaunchContinuationDeps } from './structured-agent-session-launch-continuation'

const writeNote = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('../../../native-chat/agent-session-wire/structured-agent-session-orca-note', () => ({
  writeStructuredAgentSessionOrcaNote: writeNote
}))

const refused = (sessionId: string): StructuredAgentSessionContinuationOutcome => ({
  sessionId,
  outcome: 'refused',
  reason: SUBSCRIPTION_FAILURE_COPY.subscriptionSignedOut
})
const continued = (sessionId: string): StructuredAgentSessionContinuationOutcome => ({
  sessionId,
  outcome: 'continued'
})

let stateDirectory: string

beforeEach(() => {
  stateDirectory = mkdtempSync(join(tmpdir(), 'orca-held-'))
})

afterEach(() => {
  rmSync(stateDirectory, { recursive: true, force: true })
})

type World = {
  now: number
  signedIn: boolean
  wanted: boolean
  asked: string[][]
  starts: number
  told: string[]
  answer: (sessionId: string) => StructuredAgentSessionContinuationOutcome
}

function createHold() {
  const world: World = {
    now: 0,
    signedIn: false,
    wanted: true,
    asked: [],
    starts: 0,
    told: [],
    answer: continued
  }
  const hold = new HeldRestartContinuations({
    stateDirectory,
    now: () => world.now,
    everyMs: 60_000,
    signedIn: async () => world.signedIn,
    wanted: () => world.wanted,
    startsOf: () => world.starts,
    tellNotCarriedOn: async (id) => {
      world.told.push(id)
    },
    continueChats: async (ids) => {
      world.asked.push(ids)
      return ids.map(world.answer)
    }
  })
  return { world, hold }
}

describe('held restart continuations', () => {
  it('knows a refusal for want of a sign-in from any other', () => {
    expect(isSignedOutRefusal(refused('a'))).toBe(true)
    expect(isSignedOutRefusal({ sessionId: 'a', outcome: 'refused', reason: 'busy' })).toBe(false)
    expect(isSignedOutRefusal(continued('a'))).toBe(false)
  })

  it('asks nothing until a sign-in can be used, then once', async () => {
    const { world, hold } = createHold()
    await hold.hold(['a', 'b'])
    await hold.look()
    expect(world.asked).toEqual([])
    world.signedIn = true
    await hold.look()
    await hold.look()
    expect(world.asked).toEqual([['a', 'b']])
    expect(hold.sessionIds).toEqual([])
    hold.stop()
  })

  it('still holds them after another restart', async () => {
    const first = createHold()
    await first.hold.hold(['a'])
    first.hold.stop()
    const second = createHold()
    second.world.signedIn = true
    await second.hold.look()
    expect(second.world.asked).toEqual([['a']])
    const third = createHold()
    await third.hold.loaded
    expect(third.hold.sessionIds).toEqual([])
  })

  it('keeps a chat refused again and asks less often', async () => {
    const { world, hold } = createHold()
    await hold.hold(['a'])
    world.signedIn = true
    world.answer = refused
    await hold.look()
    world.now += 30_000
    await hold.look()
    expect(world.asked).toHaveLength(1)
    world.now += 40_000
    world.answer = continued
    await hold.look()
    expect(world.asked).toHaveLength(2)
    expect(hold.sessionIds).toEqual([])
  })

  it('says so in the chat when it gives a job up', async () => {
    const { world, hold } = createHold()
    await hold.hold(['a'])
    world.now += 25 * 60 * 60_000
    world.signedIn = true
    await hold.look()
    expect(world.asked).toEqual([])
    expect(world.told).toEqual(['a'])
    expect(hold.sessionIds).toEqual([])
  })

  it('tells a held chat, and asks it nothing, once continuing is switched off', async () => {
    const { world, hold } = createHold()
    await hold.hold(['a'])
    world.signedIn = true
    world.wanted = false
    await hold.look()
    expect(world.asked).toEqual([])
    expect(world.told).toEqual(['a'])
    expect(hold.sessionIds).toEqual([])
    hold.stop()
  })

  it('tells what the last run held when this start has continuing switched off', async () => {
    writeFileSync(
      join(stateDirectory, 'held-restart-continuations.json'),
      JSON.stringify({ a: { heldAt: Date.now(), starts: 3 } })
    )
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const host = {
        deps: {
          journalDatabase: { stateDirectory },
          store: { getRecord: () => ({ lease: { runtimeFence: 3 } }) }
        },
        restartResume: {},
        mutations: {}
      }
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a held chat reads only these members.
      structuredAgentSessionLaunchContinuationDeps(host as never, () => false)
      await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(0))
      await vi.advanceTimersByTimeAsync(15_000)
      await vi.waitFor(() => expect(writeNote).toHaveBeenCalledTimes(1))
    } finally {
      vi.useRealTimers()
    }
  })

  it('says nothing for a chat somebody has started since', async () => {
    const { world, hold } = createHold()
    await hold.hold(['a'])
    world.starts = 1
    world.now += 25 * 60 * 60_000
    await hold.look()
    expect(world.told).toEqual([])
    expect(hold.sessionIds).toEqual([])
  })

  it('says so too when the restart no longer offers the job', async () => {
    const { world, hold } = createHold()
    world.signedIn = true
    world.answer = () => ({ sessionId: 'someone else', outcome: 'continued' })
    await hold.hold(['a'])
    await hold.look()
    expect(world.told).toEqual(['a'])
    expect(hold.sessionIds).toEqual([])
  })

  it("leaves only a held chat's carry-on message to the hold", async () => {
    const said = (text: string) => ({
      kind: 'message' as const,
      role: 'user' as const,
      blocks: [{ type: 'text' as const, text }]
    })
    const carryOn = said(AGENT_SESSION_RESTART_WORK_CONTINUATION_MESSAGE)
    expect(await isHeldRestartCarryOn(() => stateDirectory, 'a', carryOn)).toBe(false)
    const hold = heldRestartContinuationsFor({
      stateDirectory,
      signedIn: async () => false,
      wanted: () => true,
      startsOf: () => 0,
      tellNotCarriedOn: async () => {},
      continueChats: async () => []
    })
    await hold.hold(['a'])
    expect(await isHeldRestartCarryOn(() => stateDirectory, 'a', carryOn)).toBe(true)
    expect(await isHeldRestartCarryOn(() => stateDirectory, 'a', said('Please carry on.'))).toBe(
      false
    )
    expect(await isHeldRestartCarryOn(() => stateDirectory, 'b', carryOn)).toBe(false)
    hold.stop()
    // Before this start has made its hold: the record an earlier run left answers.
    const earlier = join(stateDirectory, 'earlier')
    mkdirSync(earlier)
    writeFileSync(
      join(earlier, 'held-restart-continuations.json'),
      JSON.stringify({ a: { heldAt: 0, starts: 0 } })
    )
    expect(await isHeldRestartCarryOn(() => earlier, 'a', carryOn)).toBe(true)
  })
})
