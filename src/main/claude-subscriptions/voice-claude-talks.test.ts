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
    signInAgainMs?: number
    source?: 'crm' | 'local'
    openLive?: (token: string, onLimit: (at?: number) => void) => unknown
    more?: Partial<VoiceClaudeTalksDeps>
  } = {}
) {
  const { state, standIn } = world()
  const owner: { value: VoiceClaudeOwner } = { value: { credential: credential(), waiting: false } }
  const seen: string[] = []
  const runReply = vi.fn(async (request: VoiceReplyRequest) => {
    seen.push(request.token)
    request.onText('Hello ')
    await Promise.resolve()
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
    ...(options.openLive ? { openLive: options.openLive as never } : {}),
    ...(options.ttlMs ? { ttlMs: options.ttlMs } : {}),
    ...(options.sweepMs ? { sweepMs: options.sweepMs } : {}),
    ...(options.signInAgainMs ? { signInAgainMs: options.signInAgainMs } : {}),
    ...options.more
  })
  return { talks, state, owner, seen, runReply }
}

const all: VoiceClaudeTalks[] = []
afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(all.splice(0).map((t) => t.dispose()))
})
const make = (options?: Parameters<typeof setup>[0]) => {
  const rig = setup(options)
  all.push(rig.talks)
  return rig
}
const OWNER_SERVICE = { service: 'the-owners-voice-service', ownCall: true }
const whole = async (talks: VoiceClaudeTalks, talkId: string, replyId: string) => {
  let after = 0
  let text = ''
  for (let i = 0; i < 20; i += 1) {
    const part = await talks.read(talkId, replyId, after)
    text += part.text
    after = part.next
    if (part.done) {
      return { text, ...(part.error ? { error: part.error.message } : {}) }
    }
  }
  return { text }
}
const started = async (
  rig: ReturnType<typeof setup>,
  caller?: Parameters<VoiceClaudeTalks['start']>[0]
): Promise<string> => {
  const r = await rig.talks.start(caller)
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
      seenAll + JSON.stringify(started1) + JSON.stringify(await rig.talks.status(talkId))
    ).not.toMatch(/sk-ant/)
    await rig.talks.end(talkId)
    expect(rig.state.released).toEqual(['lease-1'])
    expect(await rig.talks.status(talkId)).toMatchObject({ state: 'unknown' })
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

  it('a second program asking every few seconds never takes the talk of an open call', async () => {
    const log: string[] = []
    const rig = make({ more: { log: (kind) => log.push(kind) } })
    const call = await started(rig, OWNER_SERVICE)
    for (let i = 0; i < 4; i += 1) {
      expect(await rig.talks.start({ service: 'a-test-rig' })).toMatchObject({
        ok: false,
        code: 'call-open',
        message: expect.stringMatching(/A call is open/)
      })
      // A program that says nothing about itself (an older one) is refused the same way.
      expect(await rig.talks.start()).toMatchObject({ ok: false, code: 'call-open' })
      const { replyId } = await rig.talks.ask(call, { system: '', prompt: 'x' })
      expect(await whole(rig.talks, call, replyId)).toEqual({ text: 'Hello there.' })
    }
    expect(await rig.talks.status(call)).toEqual({ state: 'active', refused: 8 })
    expect(rig.state.held.size).toBe(1)
    expect(rig.state.released).toEqual([])
    expect(log).toEqual(Array(8).fill('refused, a call is open'))
  })

  it('only the owner’s own start of a call takes over: the running answer finishes and the older one is told where the call went', async () => {
    const log: string[] = []
    const rig = make({ more: { log: (kind) => log.push(kind) } })
    const older = await started(rig, { service: 'a-test-rig' })
    const { replyId } = await rig.talks.ask(older, { system: '', prompt: 'x' })
    const newer = await started(rig, OWNER_SERVICE)
    expect(await whole(rig.talks, older, replyId)).toEqual({ text: 'Hello there.' })
    expect(await rig.talks.status(older)).toEqual({
      state: 'stopped',
      message: 'You started a call on another device, so I carry on there.'
    })
    await expect(rig.talks.ask(older, { system: '', prompt: 'x' })).rejects.toThrow(
      /carry on there/
    )
    expect(await rig.talks.status(newer)).toEqual({ state: 'active' })
    await vi.waitFor(() => expect(rig.state.released).toEqual(['lease-1']))
    expect(log).toEqual(['taken over by the owner’s own call'])
  })

  it('the same voice service starting again replaces its own talk, and never speaks of a newer one', async () => {
    const rig = make()
    const first = await started(rig, { service: 'mine' })
    const second = await started(rig, { service: 'mine' })
    expect(await rig.talks.status(first)).toEqual({
      state: 'stopped',
      message: 'The talk has ended.'
    })
    expect(await rig.talks.status(second)).toEqual({ state: 'active' })
    await vi.waitFor(() => expect(rig.state.released).toEqual(['lease-1']))
  })

  it('a talk nobody asks about any more does not count as an open call', async () => {
    let now = 1_000_000
    const rig = make({ more: { now: () => now, sweepMs: 3_600_000 } })
    await started(rig, OWNER_SERVICE)
    now += 61_000
    expect(await rig.talks.start({ service: 'later' })).toMatchObject({ ok: true })
  })

  it('the knowledge worker’s own door keeps one talk, the newest', async () => {
    const rig = make({ more: { leaseName: 'knowledge' } })
    const first = await started(rig)
    const second = await started(rig)
    expect(await rig.talks.status(first)).toMatchObject({ state: 'stopped' })
    expect(await rig.talks.status(second)).toEqual({ state: 'active' })
  })

  it('the voice service not asking (a lost phone, a crashed service) ends the talk and hands the lease back', async () => {
    const rig = make({ ttlMs: 60, sweepMs: 20 })
    const talkId = await started(rig)
    await vi.waitFor(() => expect(rig.state.released).toEqual(['lease-1']))
    expect(await rig.talks.status(talkId)).toMatchObject({ state: 'unknown' })
  })

  it('a hidden page changes nothing: a service that keeps asking keeps the talk, with no page involved', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(Date.UTC(2026, 0, 1))
    const rig = make({ ttlMs: 120, sweepMs: 20 })
    const talkId = await started(rig)
    for (let i = 0; i < 12; i += 1) {
      await vi.advanceTimersByTimeAsync(30)
      expect(await rig.talks.status(talkId)).toEqual({ state: 'active' })
    }
    expect(rig.state.released).toEqual([])
  })

  it('the CRM sign-in ending in the middle of a talk ends it at once and hands the lease back', async () => {
    const rig = make()
    const talkId = await started(rig)
    const { replyId } = await rig.talks.ask(talkId, { system: '', prompt: 'x' })
    rig.owner.value = { credential: null, waiting: false }
    await rig.talks.signInEnded(credential())
    expect(await rig.talks.status(talkId)).toMatchObject({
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
    expect(await rig.talks.status(talkId)).toEqual({ state: 'active' })
    rig.owner.value = { credential: credential('someone-else'), waiting: false }
    // Another account is the signed-in one now: the talk that began on the first account ends and its lease is handed back.
    expect(await rig.talks.status(talkId)).toMatchObject({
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
    expect(await rig.talks.status(talkId)).toMatchObject({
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
      request.onLimit(Date.UTC(2100, 0, 1))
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
    await Promise.resolve()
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
    await vi.waitFor(() => expect(aborted.length).toBeGreaterThanOrEqual(1))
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
    expect(await voice.talks.status(call)).toEqual({ state: 'active' })
    const took = { tokensIn: 5, tokensOut: 2, weekPercent: 9, fiveHourPercent: null }
    mine.runReply.mockImplementationOnce(async (request: VoiceReplyRequest) => {
      expect(request.model).toBe('small')
      expect(request.effort).toBe('medium')
      request.onUse?.(took)
      return { text: '' }
    })
    await mine.talks.ask(night, { system: 's', prompt: 'p', model: 'small', effort: 'medium' })
    await vi.waitFor(() => expect(ended).toHaveBeenCalledWith(took, false))
    await expect(
      mine.talks.ask(night, { system: 's', prompt: 'p', model: 'large' })
    ).rejects.toThrow(/not offered/)
    await expect(
      voice.talks.ask(call, { system: 's', prompt: 'p', model: 'small' })
    ).rejects.toThrow(/not offered/)
    await mine.talks.end(night)
    expect(await voice.talks.status(call)).toEqual({ state: 'active' })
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

describe('the one conversation of a call', () => {
  /** A kept-open Claude: the first one is full at its first question, so the talk moves to the other subscription. */
  const conversations = (fullAtFirst: boolean) => {
    const opened: { token: string; notes: string[]; closed: boolean; stops: number }[] = []
    const openLive = (token: string, onLimit: (at?: number) => void) => {
      const it = { token, notes: [] as string[], closed: false, stops: 0 }
      const full = fullAtFirst && opened.length === 0
      opened.push(it)
      let usable = true
      let release = () => {}
      return {
        get usable() {
          return usable
        },
        note: (text: string) => it.notes.push(text),
        ask: async (text: string, onText: (t: string) => void) => {
          if (full) {
            usable = false
            onLimit()
            throw new VoiceReplyRefused('The Claude subscription allowance is used up.')
          }
          onText(`${text}!`)
          if (text === 'long') {
            await new Promise<void>((done) => (release = done))
          }
          return { text: `${text}!` }
        },
        interrupt: async () => {
          it.stops += 1
          release()
        },
        quiet: async () => {},
        close: () => {
          usable = false
          it.closed = true
        }
      }
    }
    return { opened, openLive }
  }
  const answer = async (rig: ReturnType<typeof setup>, talkId: string, text: string) => {
    const { replyId } = await rig.talks.say(talkId, text)
    let heard = ''
    for (let after = 0; ;) {
      const part = await rig.talks.read(talkId, replyId, after)
      heard += part.text
      after = part.next
      if (part.done) {
        return { heard, error: part.error }
      }
    }
  }

  it('moves to another subscription inside one answer, and the caller only hears words', async () => {
    const { opened, openLive } = conversations(true)
    const rig = make({ openLive })
    const talkId = await started(rig)
    await rig.talks.open(talkId, { system: 's', first: 'the chat' })
    expect(await answer(rig, talkId, 'one')).toEqual({ heard: 'one!', error: undefined })
    expect(opened.map((each) => each.token)).toEqual([token('a'), token('b')])
    expect(opened[1]!.notes).toEqual(['the chat'])
    expect(opened[0]!.closed).toBe(true)
  })

  it('stops an answer and goes on in the same conversation, which ends with the talk', async () => {
    const { opened, openLive } = conversations(false)
    const rig = make({ openLive })
    const talkId = await started(rig)
    await expect(rig.talks.say(talkId, 'too early')).rejects.toThrow(/not open/)
    await rig.talks.open(talkId, { system: 's', first: 'the chat' })
    const { replyId } = await rig.talks.say(talkId, 'long')
    await rig.talks.cancel(talkId, replyId)
    expect(opened[0]!.stops).toBe(1)
    rig.talks.note(talkId, 'a job ended')
    expect((await answer(rig, talkId, 'two')).heard).toBe('two!')
    expect(opened).toHaveLength(1)
    expect(opened[0]!.notes).toEqual(['the chat', 'a job ended'])
    await rig.talks.end(talkId)
    expect(opened[0]!.closed).toBe(true)
  })

  it('never drops a newer question that waits: only the newest reply of the conversation stops the conversation', async () => {
    const { opened, openLive } = conversations(false)
    const rig = make({ openLive })
    const talkId = await started(rig)
    await rig.talks.open(talkId, { system: 's', first: 'the chat' })
    const first = await rig.talks.say(talkId, 'long')
    const second = await rig.talks.say(talkId, 'two') // asked at once, before the cut of the first reached the server
    await rig.talks.cancel(talkId, first.replyId) // the old reply's cancel comes after the newer question was asked
    expect(opened[0]!.stops).toBe(0) // the conversation is not stopped by it
    let heard = ''
    for (let after = 0; ;) {
      const part = await rig.talks.read(talkId, second.replyId, after)
      heard += part.text
      after = part.next
      if (part.done) {
        break
      }
    }
    expect(heard).toBe('two!') // and the newer question was asked and answered
  })

  it('still stops the newest reply, and an older one cancelled alone', async () => {
    const { opened, openLive } = conversations(false)
    const rig = make({ openLive })
    const talkId = await started(rig)
    await rig.talks.open(talkId, { system: 's', first: 'the chat' })
    const only = await rig.talks.say(talkId, 'long')
    await rig.talks.cancel(talkId, only.replyId)
    expect(opened[0]!.stops).toBe(1)
  })
})

describe('the same person signing in again keeps the talk (item 357)', () => {
  const person = (id: string, userId: string | null = 'user-7'): ClaudeSubscriptionCredential => ({
    ...credential(id),
    ...(userId ? { userId } : {})
  })
  const again = (credential: ClaudeSubscriptionCredential): ClaudeSubscriptionCredential => ({
    ...credential,
    ending: 'signing-in-again'
  })
  const makeFor = async (options?: Parameters<typeof setup>[0]) => {
    const rig = make(options)
    rig.owner.value = { credential: person('sign-in-1'), waiting: false }
    const talkId = await started(rig)
    return { rig, talkId }
  }
  const stoppedMessage = /sign-in has ended/

  it('signing in again in the same browser: the talk waits, then goes on under the new sign-in with its lease', async () => {
    const { rig, talkId } = await makeFor()
    // The old sign-in ends first, the new one only after the CRM has answered.
    rig.owner.value = { credential: null, waiting: false }
    await rig.talks.signInEnded(again(person('sign-in-1')))
    expect(await rig.talks.status(talkId)).toEqual({ state: 'active' })
    expect(rig.state.released).toEqual([])
    // Until the new sign-in is valid no reply is asked, and the refusal says why in plain words.
    await expect(rig.talks.ask(talkId, { system: '', prompt: 'x' })).rejects.toThrow(
      /being renewed/
    )
    rig.owner.value = { credential: person('sign-in-2'), waiting: false }
    expect(await rig.talks.status(talkId)).toEqual({ state: 'active' })
    const { replyId } = await rig.talks.ask(talkId, { system: '', prompt: 'x' })
    expect((await rig.talks.read(talkId, replyId, 0)).text).toContain('Hello')
    expect(rig.state.released).toEqual([])
  })

  it('the new sign-in already there when the old one ends (another browser): followed at once', async () => {
    const { rig, talkId } = await makeFor()
    rig.owner.value = { credential: person('sign-in-2'), waiting: false }
    await rig.talks.signInEnded(again(person('sign-in-1')))
    expect(await rig.talks.status(talkId)).toEqual({ state: 'active' })
    await rig.talks.ask(talkId, { system: '', prompt: 'x' })
    expect(rig.state.released).toEqual([])
  })

  it('a renewed sign-in of the same person, with no end of the old one, is followed', async () => {
    const { rig, talkId } = await makeFor()
    rig.owner.value = { credential: person('sign-in-2'), waiting: false }
    expect(await rig.talks.status(talkId)).toEqual({ state: 'active' })
    await rig.talks.ask(talkId, { system: '', prompt: 'x' })
    expect(rig.state.released).toEqual([])
  })

  it('signing out ends the talk at once, whatever person it was for', async () => {
    const { rig, talkId } = await makeFor()
    rig.owner.value = { credential: null, waiting: false }
    await rig.talks.signInEnded(person('sign-in-1'))
    expect(await rig.talks.status(talkId)).toMatchObject({
      state: 'stopped',
      message: stoppedMessage
    })
    expect(rig.state.released).toEqual(['lease-1'])
  })

  it('another person signing in ends the talk, also while it waits for a sign-in', async () => {
    const first = await makeFor()
    first.rig.owner.value = { credential: person('sign-in-2', 'user-8'), waiting: false }
    expect(await first.rig.talks.status(first.talkId)).toMatchObject({
      state: 'stopped',
      message: stoppedMessage
    })
    await vi.waitFor(() => expect(first.rig.state.released).toEqual(['lease-1']))
    const waiting = await makeFor()
    waiting.rig.owner.value = { credential: null, waiting: false }
    await waiting.rig.talks.signInEnded(again(person('sign-in-1')))
    expect(await waiting.rig.talks.status(waiting.talkId)).toEqual({ state: 'active' })
    waiting.rig.owner.value = { credential: person('sign-in-3', 'user-8'), waiting: false }
    expect(await waiting.rig.talks.status(waiting.talkId)).toMatchObject({
      state: 'stopped',
      message: stoppedMessage
    })
  })

  it('no valid sign-in in time ends the talk', async () => {
    const { rig, talkId } = await makeFor({ signInAgainMs: 40 })
    rig.owner.value = { credential: null, waiting: false }
    await rig.talks.signInEnded(again(person('sign-in-1')))
    expect(await rig.talks.status(talkId)).toEqual({ state: 'active' })
    await vi.waitFor(async () => expect((await rig.talks.status(talkId)).state).toBe('stopped'))
    expect(await rig.talks.status(talkId)).toMatchObject({
      state: 'stopped',
      message: stoppedMessage
    })
    await vi.waitFor(() => expect(rig.state.released).toEqual(['lease-1']))
  })

  it('a talk that does not know its person is never followed to another sign-in', async () => {
    const rig = make()
    rig.owner.value = { credential: person('sign-in-1', null), waiting: false }
    const talkId = await started(rig)
    rig.owner.value = { credential: person('sign-in-2', null), waiting: false }
    expect(await rig.talks.status(talkId)).toMatchObject({
      state: 'stopped',
      message: stoppedMessage
    })
  })
})

describe('the voice service of today, which never opens a conversation, gets the same answers as before', () => {
  it('start, ask, prepared ask, read, cancel, status, end: no open conversation is touched, nothing new runs', async () => {
    const opened = vi.fn(() => {
      throw new Error('a conversation was opened without voiceClaude.open')
    })
    const rig = make({ openLive: opened as never })
    const talkId = await started(rig)
    expect(await rig.talks.status(talkId)).toEqual({ state: 'active' })
    // The ordinary reply: system and prompt in one call, words read back.
    const one = await rig.talks.ask(talkId, { system: 'be brief', prompt: 'hi' })
    let words = ''
    for (let after = 0; ;) {
      const part = await rig.talks.read(talkId, one.replyId, after)
      words += part.text
      after = part.next
      if (part.done) {
        break
      }
    }
    expect(words).toBe('Hello there.')
    expect(rig.runReply).toHaveBeenCalledTimes(1)
    expect(rig.runReply.mock.calls[0]![0]).toMatchObject({ system: 'be brief', prompt: 'hi' })
    // A reply prepared while the person speaks, then given its words.
    const held = await rig.talks.ask(talkId, { system: 'be brief' })
    await rig.talks.ask(talkId, { system: 'be brief', prompt: 'again', replyId: held.replyId })
    for (let after = 0; ;) {
      const part = await rig.talks.read(talkId, held.replyId, after)
      after = part.next
      if (part.done) {
        break
      }
    }
    // Stopping a reply of the old kind only cuts that reply; no conversation exists to stop.
    const slow = await rig.talks.ask(talkId, { system: 's', prompt: 'x' })
    await rig.talks.cancel(talkId, slow.replyId)
    // Telling a conversation that does not exist does nothing; asking one that does not exist is refused in plain words.
    rig.talks.note(talkId, 'a note')
    await expect(rig.talks.say(talkId, 'hello')).rejects.toBeInstanceOf(VoiceReplyRefused)
    await expect(rig.talks.say(talkId, 'hello')).rejects.toThrow(/not open/)
    expect(opened).not.toHaveBeenCalled()
    await rig.talks.end(talkId)
    expect(rig.state.released).toEqual(['lease-1'])
    expect(await rig.talks.status(talkId)).toMatchObject({ state: 'unknown' })
  })

  it('a talk without a sign-in person known behaves exactly as before when its sign-in ends or another begins', async () => {
    const rig = make()
    const talkId = await started(rig)
    rig.owner.value = { credential: credential('someone-else'), waiting: false }
    expect(await rig.talks.status(talkId)).toMatchObject({
      state: 'stopped',
      message: expect.stringMatching(/sign-in has ended/)
    })
  })
})

describe('the voice’s kept-open conversation beside the knowledge worker’s door', () => {
  it('while a kept-open conversation is on, the voice talk is on, so the knowledge worker waits; it ends with the talk', async () => {
    const opened: { closed: boolean }[] = []
    const openLive = () => {
      const it = { closed: false }
      opened.push(it)
      return {
        usable: true,
        note: () => {},
        ask: async () => ({ text: '' }),
        interrupt: async () => {},
        quiet: async () => {},
        close: () => {
          it.closed = true
        }
      }
    }
    const voice = make({ openLive })
    expect(voice.talks.isOn).toBe(false)
    const call = await started(voice)
    await voice.talks.open(call, { system: 's', first: 'the chat' })
    expect(opened).toHaveLength(1)
    expect(voice.talks.isOn).toBe(true)
    await voice.talks.end(call)
    expect(opened[0]!.closed).toBe(true)
    expect(voice.talks.isOn).toBe(false)
  })

  it('a knowledge worker’s talk cannot open a kept-open conversation', async () => {
    const openLive = vi.fn()
    const mine = make({ openLive, more: { leaseName: 'knowledge', mayUse: () => true } })
    const night = await started(mine)
    await expect(mine.talks.open(night, { system: 's', first: 'x' })).rejects.toThrow(
      /Only the voice/
    )
    await expect(mine.talks.say(night, 'hi')).rejects.toThrow(/not open/)
    expect(openLive).not.toHaveBeenCalled()
  })
})
