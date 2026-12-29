import assert from 'node:assert/strict'
import { test } from 'vitest'
import * as real from '../../voice-layer/chat_pc.generated.mjs'
import { chatKeyOf, createChatBridge, startBridgeServer } from '../../voice-layer/chat_bridge.mjs'

// The app's own reading code, with only the chat list made simple.
const app = {
  ...real,
  listVoiceChatsOf: (_bot, list, keyOf) =>
    list.map((c) => ({
      key: keyOf(c.id),
      label: c.id,
      sessionId: c.id,
      state: 'idle',
      kind: 'floor'
    }))
}
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const EPOCH = 'e'

const message = (sequence, role, text, extra = {}) => ({
  itemId: `i${sequence}`,
  revision: 1,
  sequence,
  observedAt: 1_700_000_000_000 + sequence * 1000,
  body: { kind: 'message', role, blocks: [{ type: 'text', text }] },
  ...extra
})

/** A server of made-up chats: each chat is a list of items; history answers tail, before and after like the real one. */
function serverOf(chats, { delayMs = 0 } = {}) {
  const calls = []
  const flags = { reset: false, lines: true }
  const kept = []
  const cursor = (items) => (items.length ? { epoch: EPOCH, sequence: items[0].sequence } : null)
  const call = async (method, params) => {
    calls.push({ method, params })
    if (delayMs) {
      await sleep(delayMs)
    }
    if (method === 'status.get') {
      return { capabilities: flags.lines ? ['chat-voice-lines.v1'] : [] }
    }
    if (method === 'bots.list') {
      return { bots: [{ id: 'bot', hostId: 'local', agent: 'claude' }] }
    }
    if (method === 'bots.chatTree') {
      return { chats: Object.keys(chats).map((id) => ({ id })) }
    }
    if (method === 'agentSession.history') {
      const all = chats[params.sessionId].items
      const limit = params.limit ?? 40
      let rows
      const reset = flags.reset && params.direction === 'after'
      if (params.direction === 'tail' || reset) {
        rows = all.slice(-limit)
      } else if (params.direction === 'before') {
        rows = all.filter((item) => item.sequence < params.cursor.sequence).slice(-limit)
      } else {
        rows = all.filter((item) => item.sequence > params.cursor.sequence).slice(0, limit)
      }
      const first = rows[0]
      return {
        ok: !reset,
        page: {
          sessionId: params.sessionId,
          epoch: EPOCH,
          fence: 3,
          direction: reset ? 'tail' : params.direction,
          items: rows,
          removedItemIds: [],
          submissions: [],
          window: {
            oldest: cursor(rows),
            newest: rows.length ? { epoch: EPOCH, sequence: rows.at(-1).sequence } : null,
            nextCursor: cursor(rows) ?? params.cursor
          },
          hasOlder: first ? all.some((item) => item.sequence < first.sequence) : false,
          hasNewer: false
        }
      }
    }
    if (method === 'chatVoiceLines.append') {
      kept.push(...params.lines)
      return { kept: kept.length }
    }
    if (method === 'agentSession.item') {
      const chat = chats[params.sessionId]
      return {
        item:
          chat.whole?.[params.itemId] ?? chat.items.find((i) => i.itemId === params.itemId) ?? null
      }
    }
    if (method === 'agentSession.find') {
      const hit = chats[params.sessionId].items.find((i) =>
        JSON.stringify(i.body).includes(params.query)
      )
      return { match: hit ? { itemId: hit.itemId, sequence: hit.sequence } : null }
    }
    throw new Error(`unexpected ${method}`)
  }
  return { call, calls, chats, flags, kept }
}

const talk = (n, prefix) =>
  Array.from({ length: n }, (_, i) =>
    message(i + 1, i % 2 ? 'assistant' : 'user', `${prefix} ${i + 1} ${'padding '.repeat(4)}`)
  )

const KEY = chatKeyOf('a')

test('the first report holds the whole chat, a sentence from 50 messages back among it', async () => {
  const items = talk(450, 'line')
  items[399] = message(400, 'user', 'The plot is 2.5 acres, not one.')
  const server = serverOf({ a: { items }, b: { items: talk(5, 'other') } })
  const bridge = createChatBridge({ call: server.call, app, pollMs: 40, listMs: 500 })
  const opened = await bridge.open(KEY)
  const { record } = opened.snapshot
  assert.ok(record.entries.some((entry) => entry.text.startsWith('The plot is 2.5 acres')))
  assert.ok(record.entries.some((entry) => entry.text.startsWith('line 1 ')))
  assert.equal(record.more, false)
  assert.equal(record.older, 0)
  assert.ok(server.calls.some((c) => c.params?.direction === 'before'))
  bridge.close(opened.talkId)
})

test('older pages that arrive later change only what is said to be left out, never the entries already given', async () => {
  const items = talk(4000, 'line')
  const server = serverOf({ a: { items } }, { delayMs: 30 })
  const bridge = createChatBridge({
    call: server.call,
    app,
    pollMs: 40,
    listMs: 500,
    openWaitMs: 150
  })
  const opened = await bridge.open(KEY)
  const given = opened.snapshot.record
  assert.equal(given.more, true, 'the rest is still being read')
  const ids = given.entries.map((entry) => `${entry.id}:${entry.rev}`)
  let seq = opened.seq
  let last = opened.snapshot.record
  for (let tries = 0; tries < 60 && last.more; tries += 1) {
    const news = await bridge.latest(opened.talkId, seq, 200)
    seq = news.seq
    last = news.snapshot.record
  }
  assert.equal(last.more, false)
  const now = new Set(last.entries.map((entry) => `${entry.id}:${entry.rev}`))
  assert.ok(
    ids.every((id) => now.has(id)),
    'nothing given changed'
  )
  assert.ok(last.entries.length > given.entries.length)
  bridge.close(opened.talkId)
})

test('a move to another chat starts an empty record: nothing of the first chat is in the second', async () => {
  const server = serverOf({ a: { items: talk(30, 'secret-a') }, b: { items: talk(10, 'plain-b') } })
  const bridge = createChatBridge({ call: server.call, app, pollMs: 40, listMs: 500 })
  const opened = await bridge.open(KEY)
  assert.ok(opened.snapshot.record.entries.some((e) => e.text.startsWith('secret-a')))
  const moved = await bridge.attach(opened.talkId, chatKeyOf('b'))
  assert.equal(moved.snapshot.key, chatKeyOf('b'))
  const text = JSON.stringify(moved.snapshot.record)
  assert.ok(text.includes('plain-b 1 '))
  assert.ok(!text.includes('secret-a'))
  await sleep(150)
  const later = await bridge.latest(opened.talkId, 0, 10)
  assert.ok(!JSON.stringify(later.snapshot).includes('secret-a'))
  bridge.close(opened.talkId)
})

test('a talk that ends stops the paging at once', async () => {
  const server = serverOf({ a: { items: talk(4000, 'long') } }, { delayMs: 20 })
  const bridge = createChatBridge({
    call: server.call,
    app,
    pollMs: 40,
    listMs: 500,
    openWaitMs: 100
  })
  const opened = await bridge.open(KEY)
  bridge.close(opened.talkId)
  const before = server.calls.filter((c) => c.params?.direction === 'before').length
  await sleep(300)
  assert.equal(server.calls.filter((c) => c.params?.direction === 'before').length, before)
})

test('a made-up chat of 3,000 entries: the report of it stays within the budget', async () => {
  const server = serverOf({ a: { items: talk(3000, 'budget') } })
  const bridge = createChatBridge({ call: server.call, app, pollMs: 40, listMs: 500 })
  const began = Date.now()
  const opened = await bridge.open(KEY)
  const openMs = Date.now() - began
  const size = JSON.stringify(opened.snapshot).length
  console.log(
    `3000 entries: open ${openMs} ms, snapshot ${size} characters, older ${opened.snapshot.record.older}`
  )
  assert.ok(size < 200_000)
  assert.ok(opened.snapshot.record.older > 0)
  bridge.close(opened.talkId)
})

test('news is known within one fast step, and a quiet chat costs only a small question', async () => {
  const items = talk(100, 'news')
  const server = serverOf({ a: { items } })
  const bridge = createChatBridge({
    call: server.call,
    app,
    pollMs: 30,
    listMs: 5000,
    fullMs: 60_000
  })
  const opened = await bridge.open(KEY)
  const tails = () => server.calls.filter((c) => c.params?.direction === 'tail').length
  const tailsBefore = tails()
  await sleep(200)
  assert.equal(tails(), tailsBefore, 'nothing new: no tail read, only after-questions')
  assert.ok(server.calls.some((c) => c.params?.direction === 'after'))
  items.push(message(101, 'user', 'a word typed before the call ended'))
  const began = Date.now()
  let news = await bridge.latest(opened.talkId, opened.seq, 1000)
  while (!news.snapshot.record.entries.some((e) => e.text.startsWith('a word typed'))) {
    news = await bridge.latest(opened.talkId, news.seq, 1000)
  }
  const ms = Date.now() - began
  console.log(`news seen after ${ms} ms (poll 30 ms)`)
  assert.ok(ms < 300)
  bridge.close(opened.talkId)
})

test('a step that starts running is seen without a new message, and a reset history is read again', async () => {
  const items = talk(20, 'reset')
  const server = serverOf({ a: { items } })
  const bridge = createChatBridge({
    call: server.call,
    app,
    pollMs: 30,
    listMs: 5000,
    fullMs: 60_000
  })
  const opened = await bridge.open(KEY)
  server.flags.reset = true
  items.splice(0, 5) // the server's history was cut: the first five are gone for good
  items.push(message(21, 'assistant', 'after the reset'))
  let news = await bridge.latest(opened.talkId, opened.seq, 1000)
  while (!news.snapshot.record.entries.some((e) => e.text === 'after the reset')) {
    news = await bridge.latest(opened.talkId, news.seq, 1000)
  }
  assert.ok(news.snapshot.record.entries.some((e) => e.text.startsWith('reset 6 ')))
  assert.ok(
    !news.snapshot.record.entries.some((e) => e.text.startsWith('reset 1 ')),
    'nothing of the old history stays beside the new'
  )
  bridge.close(opened.talkId)
})

const result = (sequence, head, truncated = false, extra = {}) => ({
  itemId: `r${sequence}`,
  revision: 1,
  sequence,
  observedAt: 1_700_000_000_000 + sequence * 1000,
  body: {
    kind: 'tool-call',
    name: 'Read',
    input: { file_path: 'C:\\x\\soil report.pdf' },
    state: 'completed',
    output: { head, byteLength: head.length, digest: 'd', truncated }
  },
  ...extra
})

test('"Let me check": a number that stands only in a step result, and a sentence 50 messages back, are found', async () => {
  const items = talk(120, 'talk')
  items[69] = message(70, 'user', 'I want the roof in dark green.')
  items.push(result(121, 'Bearing capacity: 187 kN per square metre.'))
  const server = serverOf({ a: { items }, b: { items: talk(4, 'other') } })
  const bridge = createChatBridge({ call: server.call, app, pollMs: 40, listMs: 500 })
  const opened = await bridge.open(KEY)
  const number = await bridge.recall(opened.talkId, KEY, 'bearing capacity of the soil report')
  assert.match(number.found[0].text, /187 kN/)
  assert.equal(number.found[0].who, 'step')
  const back = await bridge.recall(opened.talkId, KEY, 'which roof colour did I say')
  assert.match(back.found[0].text, /dark green/)
  assert.deepEqual((await bridge.recall(opened.talkId, KEY, 'zebra giraffe')).found, [])
  bridge.close(opened.talkId)
})

test('a look-up is refused for any chat but the one the talk is in, and answers 409 when the talk is over', async () => {
  const server = serverOf({ a: { items: talk(10, 'secret-a') }, b: { items: talk(10, 'plain-b') } })
  const bridge = createChatBridge({ call: server.call, app, pollMs: 40, listMs: 500 })
  const opened = await bridge.open(KEY)
  await assert.rejects(
    bridge.recall(opened.talkId, chatKeyOf('b'), 'plain'),
    (error) => error.status === 403
  )
  await bridge.attach(opened.talkId, chatKeyOf('b'))
  await assert.rejects(bridge.recall(opened.talkId, KEY, 'secret'), (error) => error.status === 403)
  const own = await bridge.recall(opened.talkId, chatKeyOf('b'), 'plain')
  assert.ok(!JSON.stringify(own).includes('secret-a'))
  const logs = []
  const http = await startBridgeServer({ bridge, token: 't', log: (line) => logs.push(line) })
  const post = (body) =>
    fetch(`http://127.0.0.1:${http.port}/bridge/recall`, {
      method: 'POST',
      headers: { Authorization: 'Bearer t' },
      body: JSON.stringify(body)
    })
  const ok = await post({ talkId: opened.talkId, key: chatKeyOf('b'), words: 'plain talk' })
  assert.equal(ok.status, 200)
  assert.equal((await post({ talkId: opened.talkId, key: KEY, words: 'x' })).status, 403)
  bridge.close(opened.talkId)
  assert.equal((await post({ talkId: opened.talkId, key: chatKeyOf('b'), words: 'x' })).status, 409)
  assert.ok(
    logs.every((line) => !line.includes('plain talk')),
    'no words in the log'
  )
  http.stop()
})

test('a result the server cut is read whole once, and a chat not yet read back is asked on the server', async () => {
  const items = talk(3000, 'long')
  items[2998] = result(2999, 'Section one. ', true)
  const whole = result(2999, 'Section one. The pile depth is 4.2 m below grade.', false)
  items[10] = message(11, 'user', 'The pile cap is poured in October.')
  const server = serverOf({ a: { items, whole: { r2999: whole } } }, { delayMs: 15 })
  const bridge = createChatBridge({
    call: server.call,
    app,
    pollMs: 40,
    listMs: 5000,
    openWaitMs: 100
  })
  const opened = await bridge.open(KEY)
  assert.equal(opened.snapshot.record.more, true)
  const cut = await bridge.recall(opened.talkId, KEY, 'pile depth in the soil report')
  assert.match(cut.found[0].text, /4\.2 m/)
  const early = await bridge.recall(opened.talkId, KEY, 'when is the pile cap poured')
  assert.match(early.found[0].text, /October/)
  bridge.close(opened.talkId)
})

test('the lines of a call go to the server for the chat the talk is in, and nowhere else', async () => {
  const server = serverOf({ a: { items: talk(5, 'lines') }, b: { items: talk(5, 'other') } })
  const bridge = createChatBridge({ call: server.call, app, pollMs: 40, listMs: 500 })
  const opened = await bridge.open(KEY)
  const lines = [
    { who: 'you', text: 'make a building', at: 10 },
    { who: 'voice', text: 'Got it.', at: 11 }
  ]
  assert.deepEqual(await bridge.keepLines(opened.talkId, KEY, lines), { kept: 2 })
  assert.deepEqual(server.kept, lines)
  await assert.rejects(
    bridge.keepLines(opened.talkId, chatKeyOf('b'), lines),
    (error) => error.status === 403
  )
  assert.deepEqual(await bridge.keepLines(opened.talkId, KEY, []), { kept: 0 })
  server.flags.lines = false
  const older = createChatBridge({ call: server.call, app, pollMs: 40, listMs: 500 })
  const second = await older.open(KEY)
  assert.deepEqual(
    await older.keepLines(second.talkId, KEY, lines),
    { kept: 0 },
    'an older server keeps nothing and is not an error'
  )
  assert.equal(server.kept.length, 2)
  bridge.close(opened.talkId)
  older.close(second.talkId)
  await assert.rejects(bridge.keepLines(opened.talkId, KEY, lines), (error) => error.status === 409)
})

test('a change to an older message is not lost when the whole read comes due (item 357)', async () => {
  const server = serverOf({ a: { items: talk(200, 'line') } })
  const changed = []
  const call = async (method, params) => {
    const answer = await server.call(method, params)
    if (method === 'agentSession.history' && params.direction === 'after' && changed.length) {
      answer.page.items = changed.splice(0)
    }
    return answer
  }
  // Every read is a whole one here: it holds the newest 75 messages only.
  const bridge = createChatBridge({ call, app, pollMs: 20, listMs: 500, fullMs: 0 })
  const opened = await bridge.open(KEY)
  changed.push({ ...message(3, 'user', 'The gate faces north after all.'), revision: 2 })
  await sleep(200)
  const { snapshot } = await bridge.latest(opened.talkId, -1, 0)
  assert.ok(snapshot.record.entries.some((entry) => entry.text.includes('faces north')))
  bridge.close(opened.talkId)
})
