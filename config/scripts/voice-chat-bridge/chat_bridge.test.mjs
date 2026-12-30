import assert from 'node:assert/strict'
import { test } from 'vitest'
import {
  chatKeyOf,
  createChatBridge,
  namedChat,
  startBridgeServer
} from '../../voice-layer/chat_bridge.mjs'

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

// A server of two chats that records every call, and the app's reading/writing code replaced by small stand-ins.
function world({
  failFirstWrite = false,
  refuseWrite = false,
  unknownChats = false,
  capabilities = [],
  writeAnswer = { ok: true },
  dock = { rows: [] },
  dockFails = false,
  assistant = false
} = {}) {
  const calls = []
  const chats = { a: { v: 1, fence: 5 }, b: { v: 1, fence: 6 } }
  let writes = 0
  const call = async (method, params) => {
    calls.push({ method, params })
    if (method === 'bots.assistant.settings') {
      return { enabled: assistant }
    }
    if (method === 'status.get') {
      return { capabilities }
    }
    if (method === 'bots.list') {
      return { bots: [{ id: 'bot', hostId: 'local', agent: 'claude' }] }
    }
    if (method === 'bots.chatTree') {
      return { chats: [{ id: 'a' }, { id: 'b' }] }
    }
    if (method === 'agentSession.history') {
      if (unknownChats && !chats[params.sessionId]) {
        throw Object.assign(new Error('not found'), { code: 'not_found' })
      }
      return { ...chats[params.sessionId], sessionId: params.sessionId }
    }
    if (method === 'orchestration.workerDockRead') {
      if (dockFails) {
        throw new Error('no such method')
      }
      return dock
    }
    if (method === 'orchestration.workerDockResult') {
      return { outcome: 'succeeded', at: Date.now(), body: 'the report itself' }
    }
    writes += 1
    if (failFirstWrite && writes === 1) {
      throw new Error('socket closed')
    }
    if (refuseWrite) {
      const error = new Error('refused')
      error.code = 'stale'
      throw error
    }
    return writeAnswer
  }
  let n = 0
  const app = {
    assistantVoiceChat: (_bot, keyOf) => ({
      key: keyOf('a'),
      label: 'Assistant',
      sessionId: 'a',
      state: 'idle',
      kind: 'assistant'
    }),
    takesSpokenMark: (capabilities) => capabilities?.includes('spoken') === true,
    listVoiceChatsOf: (_bot, list, keyOf) =>
      list.map((c) => ({
        key: keyOf(c.id),
        label: c.id,
        sessionId: c.id,
        state: 'idle',
        ...(c.id === 'b' ? { kind: 'home', main: true } : { kind: 'floor' })
      })),
    readVoiceChat: (result, _chat, where) => ({
      snapshot: { key: where.key, v: result.v, chats: where.chats.length },
      fence: result.fence,
      state: {}
    }),
    newOperationId: () => `op-${(n += 1)}`,
    chatHoldsRequest: () => false,
    sendWrite: ({ sessionId, operationId, fence, text, queue, spoken }) => ({
      method: 'agentSession.send',
      params: { sessionId, operationId, fence, text, queue, ...(spoken ? { spoken } : {}) },
      messageKey: `msg-${operationId}`
    }),
    commandWrite: (command, read, sessionId, operationId) =>
      command.requestId === 'old#1'
        ? { refused: 'That request changed or is already answered.' }
        : {
            method: `agentSession.${command.op}`,
            params: { sessionId, operationId, fence: read.fence }
          }
  }
  const bridge = createChatBridge({ call, app, pollMs: 25, listMs: 60, idleCloseMs: 400 })
  return {
    bridge,
    calls,
    chats,
    writes: () =>
      calls.filter(
        (c) => c.method.startsWith('agentSession.') && c.method !== 'agentSession.history'
      )
  }
}

test('a plain chat the talk starts in is taken, named by the page, and stays in the list; an empty chat means the main Home chat', async () => {
  const w = world()
  const plain = await w.bridge.open(chatKeyOf('plain'), 'Fix the login')
  assert.equal(plain.current, chatKeyOf('plain'))
  assert.ok(
    plain.chats.some(
      (c) => c.key === chatKeyOf('plain') && c.label === 'Fix the login' && c.kind === 'chat'
    )
  )
  const moved = await w.bridge.attach(plain.talkId, chatKeyOf('a'))
  assert.equal(moved.snapshot.key, chatKeyOf('a'))
  await w.bridge.attach(plain.talkId, chatKeyOf('plain')) // and back
  w.bridge.close(plain.talkId)
  const w2 = world()
  const empty = await w2.bridge.open('')
  assert.equal(empty.current, chatKeyOf('b'), 'the main Home chat')
  w2.bridge.close(empty.talkId)
  const w3 = world()
  const listed = await w3.bridge.list()
  assert.equal(listed.current, chatKeyOf('b'))
  assert.equal(listed.chats.length, 2)
  assert.equal(w3.bridge.active(), false, 'listing starts no reading')
})

const A = chatKeyOf('a')
const B = chatKeyOf('b')

test('with the Assistant switched on a talk starts in it; with it off, in the main Home chat', async () => {
  const on = await world({ assistant: true }).bridge.list()
  assert.equal(on.current, chatKeyOf('a'))
  assert.equal(on.chats[0].kind, 'assistant')
  const off = await world().bridge.list()
  assert.equal(off.current, chatKeyOf('b'))
  assert.ok(off.chats.every((chat) => chat.kind !== 'assistant'))
})

test('a talk opens in a listed chat only, reads it, and reports changes within a poll', async () => {
  const w = world()
  // history of an unknown session fails on a real server; the stand-in answers every session, so make zzz unknown here
  const real = w.bridge
  assert.ok(real)
  await assert.rejects(
    world({ unknownChats: true }).bridge.open(chatKeyOf('zzz')),
    /not in the list/
  )
  assert.equal(w.bridge.active(), false)
  const first = await w.bridge.open(A)
  assert.equal(first.snapshot.key, A)
  assert.equal(first.snapshot.v, 1)
  w.chats.a = { v: 2, fence: 5 }
  const began = Date.now()
  const next = await w.bridge.latest(first.talkId, first.seq, 2000)
  assert.equal(next.snapshot.v, 2)
  assert.ok(Date.now() - began < 400, 'a change shows within about a poll')
  w.bridge.close(first.talkId)
})

test('reading stops when the talk ends, and when the voice service stops asking', async () => {
  const w = world()
  const talk = await w.bridge.open(A)
  w.bridge.close(talk.talkId)
  const after = w.calls.length
  await sleep(200)
  assert.equal(w.calls.length, after, 'nothing is read after the end')
  await assert.rejects(w.bridge.latest(talk.talkId, 0, 10), /no talk/)

  const second = await world().bridge.open(A) // an abandoned talk closes itself
  const w2 = world()
  const abandoned = await w2.bridge.open(A)
  await sleep(700)
  assert.equal(w2.bridge.active(), false)
  const calls = w2.calls.length
  await sleep(150)
  assert.equal(w2.calls.length, calls)
  assert.ok(second.talkId && abandoned.talkId)
})

test('a move reads the other chat from then on', async () => {
  const w = world()
  const talk = await w.bridge.open(A)
  const moved = await w.bridge.attach(talk.talkId, B)
  assert.equal(moved.snapshot.key, B)
  await assert.rejects(w.bridge.attach(talk.talkId, chatKeyOf('nope')), /not in the list/)
  const before = w.calls.length
  await sleep(120)
  const histories = w.calls.slice(before).filter((c) => c.method === 'agentSession.history')
  assert.ok(
    histories.length > 0 && histories.every((c) => c.params.sessionId === 'b'),
    'only the chat the talk is in is read'
  )
  w.bridge.close(talk.talkId)
})

test('a command is carried out once, however many times it is asked for', async () => {
  const w = world()
  const talk = await w.bridge.open(A)
  const send = { id: 'c1', op: 'send', chatKey: A, text: 'run the tests', mode: 'queue' }
  const [x, y] = await Promise.all([
    w.bridge.command(talk.talkId, send),
    w.bridge.command(talk.talkId, send)
  ])
  const z = await w.bridge.command(talk.talkId, send)
  assert.deepEqual(x, y)
  assert.deepEqual(x, z)
  assert.equal(x.ok, true)
  assert.match(x.messageId, /^msg-op-/)
  assert.equal(w.writes().length, 1)
  w.bridge.close(talk.talkId)
})

test('a write that may have gone out is sent again with the same operation id and fence, and recorded once by the server', async () => {
  const w = world({ failFirstWrite: true })
  const talk = await w.bridge.open(A)
  const out = await w.bridge.command(talk.talkId, {
    id: 'c2',
    op: 'send',
    chatKey: A,
    text: 'hello',
    mode: 'queue'
  })
  assert.equal(out.ok, true)
  const writes = w.writes()
  assert.equal(writes.length, 2)
  assert.deepEqual(writes[0].params, writes[1].params)
  w.bridge.close(talk.talkId)
})

test('a refusal from the chat is not tried again', async () => {
  const w = world({ refuseWrite: true })
  const talk = await w.bridge.open(A)
  const out = await w.bridge.command(talk.talkId, {
    id: 'c3',
    op: 'send',
    chatKey: A,
    text: 'x',
    mode: 'queue'
  })
  assert.equal(out.ok, false)
  assert.equal(w.writes().length, 1)
  w.bridge.close(talk.talkId)
})

test('a sentence goes to the chat it was said in, even after the talk moved; a yes does not follow it', async () => {
  const w = world()
  const talk = await w.bridge.open(A)
  await w.bridge.attach(talk.talkId, B)
  const sent = await w.bridge.command(talk.talkId, {
    id: 'c4',
    op: 'send',
    chatKey: A,
    text: 'run the tests',
    mode: 'queue'
  })
  assert.equal(sent.ok, true)
  assert.equal(w.writes().at(-1).params.sessionId, 'a')
  const before = w.writes().length
  const yes = await w.bridge.command(talk.talkId, {
    id: 'c5',
    op: 'approve',
    chatKey: A,
    requestId: 'p#1',
    decision: 'accept'
  })
  const answer = await w.bridge.command(talk.talkId, {
    id: 'c6',
    op: 'answer',
    chatKey: A,
    requestId: 'q#1',
    answers: {}
  })
  assert.equal(yes.ok, false)
  assert.equal(answer.ok, false)
  assert.equal(w.writes().length, before, 'nothing was written for another chat’s request')
  const here = await w.bridge.command(talk.talkId, {
    id: 'c7',
    op: 'approve',
    chatKey: B,
    requestId: 'p#1',
    decision: 'accept'
  })
  assert.equal(here.ok, true)
  assert.equal(w.writes().at(-1).params.sessionId, 'b')
  w.bridge.close(talk.talkId)
})

test('an old request is refused by the app’s own check and never written', async () => {
  const w = world()
  const talk = await w.bridge.open(A)
  const out = await w.bridge.command(talk.talkId, {
    id: 'c8',
    op: 'approve',
    chatKey: A,
    requestId: 'old#1',
    decision: 'accept'
  })
  assert.equal(out.ok, false)
  assert.equal(w.writes().length, 0)
  const unknown = await w.bridge.command(talk.talkId, {
    id: 'c9',
    op: 'send',
    chatKey: chatKeyOf('nope'),
    text: 'x'
  })
  assert.equal(unknown.ok, false)
  assert.equal(w.writes().length, 0)
  w.bridge.close(talk.talkId)
})

test('the loopback face needs its token, and a closed talk answers nothing', async () => {
  const w = world()
  const served = await startBridgeServer({ bridge: w.bridge, token: 'secret' })
  const post = async (path, body, token = 'secret') => {
    const response = await fetch(`http://127.0.0.1:${served.port}${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body)
    })
    return { status: response.status, body: await response.json() }
  }
  try {
    assert.equal((await post('/bridge/open', { key: A }, 'wrong')).status, 403)
    assert.equal((await fetch(`http://127.0.0.1:${served.port}/bridge/open`)).status, 403)
    const opened = await post('/bridge/open', { key: A })
    assert.equal(opened.status, 200)
    const { talkId } = opened.body
    assert.equal(
      (await post('/bridge/latest', { talkId: 'other', since: 0, waitMs: 10 })).status,
      409
    )
    const done = await post('/bridge/command', {
      talkId,
      command: { id: 'h1', op: 'send', chatKey: A, text: 'hi', mode: 'queue' }
    })
    assert.equal(done.body.ok, true)
    await post('/bridge/close', { talkId })
    assert.equal((await post('/bridge/latest', { talkId, since: 0, waitMs: 10 })).status, 409)
    assert.equal(
      (
        await post('/bridge/command', {
          talkId,
          command: { id: 'h2', op: 'send', chatKey: A, text: 'hi' }
        })
      ).status,
      409
    )
    assert.equal(w.writes().length, 1)
  } finally {
    served.stop()
  }
})

test('a message preview is never used as a chat’s name', () => {
  const snapshot = {
    lastReply: 'All the tests passed after I fixed the login form validation.',
    recent: [{ role: 'user', text: 'please fix the login form validation and run the tests' }]
  }
  assert.equal(namedChat('Fix the login', snapshot), 'Fix the login')
  assert.equal(
    namedChat('please fix the login form validation and run the tests', snapshot),
    'This chat'
  )
  assert.equal(
    namedChat('please fix the login form', snapshot),
    'This chat',
    'the beginning of a message'
  )
  assert.equal(
    namedChat('All the tests passed after I fixed the login form validation. More', snapshot),
    'This chat'
  )
  assert.equal(namedChat('   ', snapshot), 'This chat')
  assert.equal(namedChat(undefined, snapshot), 'This chat')
})

test('a request carries the call since the last one to a server that takes it, and nothing extra to an older one', async () => {
  for (const capabilities of [['spoken'], []]) {
    const w = world({ capabilities })
    const { talkId } = await w.bridge.open(A)
    const call = [{ who: 'owner', text: 'make it taller' }]
    const command = {
      id: 's1',
      op: 'send',
      chatKey: A,
      text: 'Make it taller.',
      mode: 'queue',
      call
    }
    assert.equal((await w.bridge.command(talkId, command)).ok, true)
    assert.deepEqual(
      w.writes().at(-1).params.spoken,
      capabilities.length ? { call, job: undefined } : undefined
    )
    w.bridge.close(talkId)
  }
})

test('a request with no call lines to carry stores no `call` field with the message (the server keeps the lines and a colleague reads none)', async () => {
  const w = world({ capabilities: ['spoken'] })
  const { talkId } = await w.bridge.open(A)
  for (const call of [[], undefined]) {
    const command = {
      id: `s-${String(call)}`,
      op: 'send',
      chatKey: A,
      text: 'Make it taller.',
      mode: 'queue',
      ...(call ? { call } : {})
    }
    assert.equal((await w.bridge.command(talkId, command)).ok, true)
    assert.equal('call' in w.writes().at(-1).params.spoken, false)
  }
  w.bridge.close(talkId)
})

// cancel_queued: the server answers ok even when it took nothing out of the queue (structured-agent-session-queued-mutations.ts)
for (const [name, answer, taken] of [
  ['deleted', { deleted: true, messageId: 'm' }, true],
  ['withdrawn already', { deleted: false, messageId: 'm', disposition: 'withdrawn' }, true],
  [
    'already handed to Claude',
    { deleted: false, messageId: 'm', disposition: 'dispatched' },
    false
  ],
  ['not in the queue any more', { deleted: false, messageId: 'm', disposition: 'missing' }, false],
  [
    'wrapped in a value',
    { ok: true, value: { deleted: false, messageId: 'm', disposition: 'dispatched' } },
    false
  ],
  ['wrapped, deleted', { ok: true, value: { deleted: true, messageId: 'm' } }, true]
]) {
  test(`a cancel of a waiting message that the server answers "${name}" is ${taken ? 'a success' : 'a failure, so the voice follows it with a stop message'}`, async () => {
    const w = world({ writeAnswer: answer })
    const talk = await w.bridge.open(A)
    const out = await w.bridge.command(talk.talkId, {
      id: 'c1',
      op: 'cancel_queued',
      chatKey: A,
      runId: 'queued:m'
    })
    assert.equal(out.ok, taken)
    if (!taken) {
      assert.equal(out.error, 'It was already handed over.')
    }
    w.bridge.close(talk.talkId)
  })
}

test('the workers of the chat are in the report, and one that is over says how it ended, without its report', async () => {
  const dock = {
    rows: [
      {
        dispatchId: 'd1',
        name: 'Sonnet',
        title: 'Fix login',
        state: 'running',
        changedAt: 1,
        startedAt: 1
      }
    ]
  }
  const { bridge, calls } = world({ dock })
  const opened = await bridge.open(chatKeyOf('a'))
  assert.deepEqual(
    opened.snapshot.workers.map((w) => [w.title, w.state, w.ended]),
    [['Fix login', 'running', false]]
  )
  dock.rows = []
  let report = opened
  for (let i = 0; i < 100 && !report.snapshot.workers?.[0]?.ended; i += 1) {
    await sleep(20)
    report = await bridge.latest(opened.talkId, report.seq, 200)
  }
  assert.equal(report.snapshot.workers[0].outcome, 'succeeded')
  assert.doesNotMatch(JSON.stringify(report.snapshot), /the report itself/)
  const reads = calls.filter((c) => c.method.startsWith('orchestration.'))
  assert.equal(reads[0].params.party, 'orca_session_id:a')
  assert.ok(reads.every((c) => /workerDock(Read|Result)$/.test(c.method)))
  bridge.close(opened.talkId)
})

test('a chat whose worker dock was read says so, even with no worker in it, and one whose dock could not be read does not', async () => {
  // read, no worker: the voice may say nothing is running
  const empty = world({ dock: { rows: [] } })
  const known = await empty.bridge.open(chatKeyOf('a'))
  assert.equal(known.snapshot.workersKnown, true)
  assert.equal(known.snapshot.workers, undefined)
  empty.bridge.close(known.talkId)
  // not read (the server has no such method or the read failed): not known, so the voice must not say nothing is running
  const broken = world({ dock: { rows: [] }, dockFails: true })
  const unknown = await broken.bridge.open(chatKeyOf('a'))
  assert.equal(unknown.snapshot.workersKnown, undefined)
  broken.bridge.close(unknown.talkId)
})
