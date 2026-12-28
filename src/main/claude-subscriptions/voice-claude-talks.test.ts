import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClaudeSubscriptionCredential } from './claude-subscription-broker-client'
import { ClaudeSubscriptionPasses } from './claude-subscription-pass'
import {
  VoiceClaudeTalks,
  type VoiceClaudeOwner,
  type VoiceClaudeTalksDeps
} from './voice-claude-talks'
import { VoiceReplyRefused, type VoiceReplyRequest } from './voice-claude-reply'

const token = (letter: string): string => `sk-ant-oat01-${letter.repeat(40)}`
const PASS = 'made-up-pass-made-up-pass-made-up-pass'

function world() {
  const state = {
    free: ['a', 'b'] as string[],
    held: new Map<string, string>(),
    allowed: true,
    order: { action: 'continue', reason: null as string | null, stopNow: false },
    released: [] as string[],
    releasedWith: [] as string[],
    seq: 0
  }
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const standIn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    const method = init?.method ?? 'GET'
    if (url.pathname.endsWith('/pass')) {
      return json(200, { pass: PASS, expiresIn: 86400 })
    }
    const path = url.pathname.replace('/v1/org/claude-pool', '')
    if (path === '/leases' && method === 'POST') {
      if (!state.allowed) {
        return json(403, { code: 'NOT_ALLOWED' })
      }
      const body = JSON.parse(String(init?.body))
      const next = state.free.find((id) => ![...state.held.values()].includes(id)) ?? state.free[0]
      if (!next) {
        return json(409, { code: 'NONE_FREE', nextFreeAt: null })
      }
      state.seq += 1
      const leaseId = `lease-${state.seq}`
      state.held.set(leaseId, next)
      void body
      return json(200, {
        leaseId,
        subscription: { id: next, name: `Sub ${next}` },
        token: token(next)
      })
    }
    const m = /^\/leases\/([^/]+)(\/usage|\/switch)?$/.exec(path)
    if (m) {
      const leaseId = m[1]!
      if (method === 'DELETE') {
        state.held.delete(leaseId)
        state.released.push(leaseId)
        return json(200, { ok: true })
      }
      if (!state.held.has(leaseId)) {
        return json(404, { code: 'NOT_FOUND' })
      }
      if (m[2] === '/usage') {
        return json(200, state.order)
      }
      const body = JSON.parse(String(init?.body))
      if (body.reason === 'limit') {
        state.free = state.free.filter((id) => id !== state.held.get(leaseId))
      }
      const next = state.free.find((id) => id !== state.held.get(leaseId))
      if (!next) {
        return json(409, { code: 'NONE_FREE', nextFreeAt: null })
      }
      state.held.set(leaseId, next)
      return json(200, {
        leaseId,
        subscription: { id: next, name: `Sub ${next}` },
        token: token(next)
      })
    }
    return json(404, {})
  })
  return { state, standIn }
}

const credential = (id = 'sign-in-1'): ClaudeSubscriptionCredential => ({
  id,
  cookie: 'crm_token=MADEUP',
  crmUrl: 'https://crm.example',
  serviceUrl: 'https://service.example',
  displayName: 'Owner'
})

function setup(
  options: {
    ttlMs?: number
    sweepMs?: number
    source?: 'crm' | 'local'
    more?: Partial<VoiceClaudeTalksDeps>
  } = {}
) {
  const { state, standIn } = world()
  const owner: { value: VoiceClaudeOwner } = { value: { credential: credential(), waiting: false } }
  const seen: string[] = []
  const runReply = vi.fn(async (request: VoiceReplyRequest) => {
    seen.push(request.token)
    request.onText('Hello ')
    await new Promise((done) => setTimeout(done, 5))
    request.onText('there.')
    return { text: 'Hello there.' }
  })
  const talks = new VoiceClaudeTalks({
    owner: () => owner.value,
    source: () => options.source ?? 'crm',
    passes: new ClaudeSubscriptionPasses({
      fetch: standIn as unknown as typeof fetch,
      now: Date.now
    }),
    fetch: standIn as unknown as typeof fetch,
    computer: () => 'this-pc',
    reply: { program: () => ({ command: 'unused' }), workDir: 'unused' },
    isolated: async () => true,
    runReply: runReply as never,
    readWaitMs: 200,
    renewMs: 3_600_000,
    holdMs: 150,
    ...(options.ttlMs ? { ttlMs: options.ttlMs } : {}),
    ...(options.sweepMs ? { sweepMs: options.sweepMs } : {}),
    ...options.more
  })
  return { talks, state, owner, seen, runReply }
}

const all: VoiceClaudeTalks[] = []
afterEach(async () => {
  await Promise.all(all.splice(0).map((t) => t.dispose()))
})
const make = (options?: Parameters<typeof setup>[0]) => {
  const rig = setup(options)
  all.push(rig.talks)
  return rig
}
const started = async (rig: ReturnType<typeof setup>): Promise<string> => {
  const r = await rig.talks.start()
  if (!r.ok) {
    throw new Error(r.message)
  }
  return r.talkId
}

describe('the voice talk takes the owner’s subscription inside Orca', () => {
  it('starts for the signed-in owner, answers a reply with words only, and gives the lease back at the end', async () => {
    const rig = make()
    const started1 = await rig.talks.start()
    expect(started1).toMatchObject({ ok: true, subscription: 'Sub a' })
    const talkId = (started1 as { talkId: string }).talkId
    const { replyId } = await rig.talks.ask(talkId, { system: 's', prompt: 'p' })
    let after = 0
    let text = ''
    let seenAll = ''
    for (let i = 0; i < 10; i += 1) {
      const part = await rig.talks.read(talkId, replyId, after)
      text += part.text
      seenAll += JSON.stringify(part)
      after = part.next
      if (part.done) {
        break
      }
    }
    expect(text).toBe('Hello there.')
    // The token reached the Claude process and nothing that is returned.
    expect(rig.seen).toEqual([token('a')])
    expect(
      seenAll + JSON.stringify(started1) + JSON.stringify(rig.talks.status(talkId))
    ).not.toMatch(/sk-ant/)
    await rig.talks.end(talkId)
    expect(rig.state.released).toEqual(['lease-1'])
    expect(rig.talks.status(talkId)).toMatchObject({ state: 'unknown' })
  })

  it('says why in plain words when nobody is signed in, the choice is local, or the person is not allowed', async () => {
    const out = make()
    out.owner.value = { credential: null, waiting: false }
    expect(await out.talks.start()).toMatchObject({ ok: false, code: 'not-signed-in' })
    const waiting = make()
    waiting.owner.value = { credential: null, waiting: true }
    expect(await waiting.talks.start()).toMatchObject({
      ok: false,
      message: expect.stringMatching(/browser/)
    })
    const local = make({ source: 'local' })
    expect(await local.talks.start()).toMatchObject({ ok: false, code: 'chose-local' })
    const refused = make()
    refused.state.allowed = false
    const r = await refused.talks.start()
    expect(r).toMatchObject({ ok: false, code: 'not-allowed' })
    expect((r as { message: string }).message).toMatch(/not been given access/)
    expect(refused.runReply).not.toHaveBeenCalled()
  })

  it('two talks at once: the newer ends the older, which is told so and handed back', async () => {
    const rig = make()
    const first = await started(rig)
    const second = await started(rig)
    expect(rig.talks.status(first)).toMatchObject({
      state: 'stopped',
      message: expect.stringMatching(/newer talk/)
    })
    expect(rig.talks.status(second)).toEqual({ state: 'active' })
    await vi.waitFor(() => expect(rig.state.released).toEqual(['lease-1']))
    await expect(rig.talks.ask(first, { system: '', prompt: 'x' })).rejects.toThrow(/newer talk/)
    expect(rig.state.held.size).toBe(1)
  })

  it('the voice service not asking (a lost phone, a crashed service) ends the talk and hands the lease back', async () => {
    const rig = make({ ttlMs: 60, sweepMs: 20 })
    const talkId = await started(rig)
    await vi.waitFor(() => expect(rig.state.released).toEqual(['lease-1']))
    expect(rig.talks.status(talkId)).toMatchObject({ state: 'unknown' })
  })

  it('a hidden page changes nothing: a service that keeps asking keeps the talk, with no page involved', async () => {
    const rig = make({ ttlMs: 120, sweepMs: 20 })
    const talkId = await started(rig)
    for (let i = 0; i < 12; i += 1) {
      await new Promise((done) => setTimeout(done, 30))
      expect(rig.talks.status(talkId)).toEqual({ state: 'active' })
    }
    expect(rig.state.released).toEqual([])
  })

  it('the CRM sign-in ending in the middle of a talk ends it at once and hands the lease back', async () => {
    const rig = make()
    const talkId = await started(rig)
    const { replyId } = await rig.talks.ask(talkId, { system: '', prompt: 'x' })
    rig.owner.value = { credential: null, waiting: false }
    await rig.talks.signInEnded(credential())
    expect(rig.talks.status(talkId)).toMatchObject({
      state: 'stopped',
      message: expect.stringMatching(/sign-in has ended/)
    })
    expect(rig.state.released).toEqual(['lease-1'])
    const part = await rig.talks.read(talkId, replyId, 0)
    expect(part.done).toBe(true)
    await expect(rig.talks.ask(talkId, { system: '', prompt: 'y' })).rejects.toThrow(
      /sign-in has ended/
    )
    expect(await rig.talks.start()).toMatchObject({ ok: false, code: 'not-signed-in' })
  })

  it('another person signing in is not the talk’s sign-in: a talk never runs on someone else’s account', async () => {
    const rig = make()
    const talkId = await started(rig)
    await rig.talks.signInEnded(credential('someone-else'))
    expect(rig.talks.status(talkId)).toEqual({ state: 'active' })
    rig.owner.value = { credential: credential('someone-else'), waiting: false }
    // Another account is the signed-in one now: the talk that began on the first account ends and its lease is handed back.
    expect(rig.talks.status(talkId)).toMatchObject({
      state: 'stopped',
      message: expect.stringMatching(/sign-in has ended/)
    })
    await vi.waitFor(() => expect(rig.state.released).toEqual(['lease-1']))
  })

  it('the service stopping the person ends the talk and the next reply is refused in plain words', async () => {
    const rig = make()
    const talkId = await started(rig)
    rig.state.order = { action: 'stop', reason: 'not_allowed', stopNow: false }
    const lease = (
      rig.talks as unknown as { talks: Map<string, { lease: { renew: () => Promise<void> } }> }
    ).talks.get(talkId)!.lease
    await lease.renew()
    expect(rig.talks.status(talkId)).toMatchObject({
      state: 'stopped',
      message: expect.stringMatching(/not been given access/)
    })
    await expect(rig.talks.ask(talkId, { system: '', prompt: 'x' })).rejects.toBeInstanceOf(
      VoiceReplyRefused
    )
  })

  it('a full subscription moves the talk, and the next reply runs on the new token', async () => {
    const rig = make()
    rig.runReply.mockImplementationOnce(async (request: VoiceReplyRequest) => {
      rig.seen.push(request.token)
      request.onLimit(Date.now() + 3_600_000)
      throw new VoiceReplyRefused('The Claude subscription allowance is used up.')
    })
    const talkId = await started(rig)
    const { replyId } = await rig.talks.ask(talkId, { system: '', prompt: 'x' })
    const failed = await rig.talks.read(talkId, replyId, 0)
    expect(failed.error).toMatchObject({ plain: true })
    const next = await rig.talks.ask(talkId, { system: '', prompt: 'y' })
    await rig.talks.read(talkId, next.replyId, 0)
    expect(rig.seen).toEqual([token('a'), token('b')])
  })

  it('a reply the voice service interrupts is cut', async () => {
    const rig = make()
    let aborted = false
    rig.runReply.mockImplementationOnce(async (request: VoiceReplyRequest) => {
      await new Promise<void>((done) => {
        request.signal?.addEventListener('abort', () => {
          aborted = true
          done()
        })
      })
      throw new Error('cut')
    })
    const talkId = await started(rig)
    const { replyId } = await rig.talks.ask(talkId, { system: '', prompt: 'x' })
    rig.talks.cancel(talkId, replyId)
    await vi.waitFor(() => expect(aborted).toBe(true))
  })
})

describe('a reply prepared while the person is still speaking', () => {
  const readAll = async (
    rig: ReturnType<typeof setup>,
    talkId: string,
    replyId: string
  ): Promise<string> => {
    let after = 0
    let text = ''
    for (let i = 0; i < 20; i += 1) {
      const part = await rig.talks.read(talkId, replyId, after)
      text += part.text
      after = part.next
      if (part.done) {
        break
      }
    }
    return text
  }

  it('starts Claude at once, holds it, and answers when the words come', async () => {
    const rig = make()
    const talkId = await started(rig)
    const answered: string[] = []
    rig.runReply.mockImplementationOnce(async (request: VoiceReplyRequest) => {
      answered.push(await request.prompt)
      request.onText('Done.')
      return { text: 'Done.' }
    })
    const { replyId } = await rig.talks.ask(talkId, { system: 'the system text' })
    expect(rig.runReply).toHaveBeenCalledTimes(1)
    await new Promise((done) => setTimeout(done, 30))
    expect(answered).toEqual([])
    expect(await rig.talks.ask(talkId, { replyId, prompt: 'the words' })).toEqual({ replyId })
    expect(await readAll(rig, talkId, replyId)).toBe('Done.')
    expect(answered).toEqual(['the words'])
  })

  it('refuses words for a reply that was never prepared, or already has its words', async () => {
    const rig = make()
    const talkId = await started(rig)
    await expect(rig.talks.ask(talkId, { replyId: 'nope', prompt: 'x' })).rejects.toBeInstanceOf(
      VoiceReplyRefused
    )
    const { replyId } = await rig.talks.ask(talkId, { system: 's', prompt: 'p' })
    await expect(rig.talks.ask(talkId, { replyId, prompt: 'again' })).rejects.toBeInstanceOf(
      VoiceReplyRefused
    )
    await expect(rig.talks.ask(talkId, {})).rejects.toBeInstanceOf(VoiceReplyRefused)
  })

  it('keeps one held reply: a newer one replaces it, and words that never come end it', async () => {
    const rig = make()
    const talkId = await started(rig)
    const aborted: boolean[] = []
    rig.runReply.mockImplementation(async (request: VoiceReplyRequest) => {
      try {
        await request.prompt
      } catch {
        aborted.push(true)
        throw new Error('no words')
      }
      return { text: '' }
    })
    await rig.talks.ask(talkId, { system: 'first' })
    const second = await rig.talks.ask(talkId, { system: 'second' })
    await new Promise((done) => setTimeout(done, 300))
    // The first was replaced (its signal aborted; it never got words); the second ran out of time.
    expect(rig.runReply).toHaveBeenCalledTimes(2)
    await expect(
      rig.talks.ask(talkId, { replyId: second.replyId, prompt: 'late' })
    ).rejects.toBeInstanceOf(VoiceReplyRefused)
    expect(aborted.length).toBeGreaterThanOrEqual(1)
  })
})

describe('the knowledge worker’s own talk beside the voice', () => {
  it('names a model of its own, tells what a reply took, and neither talk ends the other', async () => {
    const voice = make()
    const ended = vi.fn()
    const mine = make({
      more: { mayUse: (model) => model === 'small', leaseName: 'knowledge', onReplyEnd: ended }
    })
    const call = await started(voice)
    expect([voice.talks.isOn, mine.talks.isOn]).toEqual([true, false])
    const night = await started(mine)
    expect(voice.talks.status(call)).toEqual({ state: 'active' })
    const took = { tokensIn: 5, tokensOut: 2, weekPercent: 9, fiveHourPercent: null }
    mine.runReply.mockImplementationOnce(async (request: VoiceReplyRequest) => {
      expect(request.model).toBe('small')
      request.onUse?.(took)
      return { text: '' }
    })
    await mine.talks.ask(night, { system: 's', prompt: 'p', model: 'small' })
    await vi.waitFor(() => expect(ended).toHaveBeenCalledWith(took, false))
    await expect(
      mine.talks.ask(night, { system: 's', prompt: 'p', model: 'large' })
    ).rejects.toThrow(/not offered/)
    await expect(
      voice.talks.ask(call, { system: 's', prompt: 'p', model: 'small' })
    ).rejects.toThrow(/not offered/)
    await mine.talks.end(night)
    expect(voice.talks.status(call)).toEqual({ state: 'active' })
    expect(voice.talks.isOn).toBe(true)
  })

  it('says when the subscription had no more to give', async () => {
    const ended = vi.fn()
    const mine = make({ more: { onReplyEnd: ended } })
    const night = await started(mine)
    mine.runReply.mockImplementationOnce(async (request: VoiceReplyRequest) => {
      request.onLimit(undefined)
      throw new VoiceReplyRefused('full')
    })
    await mine.talks.ask(night, { system: 's', prompt: 'p' })
    await vi.waitFor(() => expect(ended).toHaveBeenCalledWith(undefined, true))
  })
})
