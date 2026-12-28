// The voice's chat bridge on this computer: reads the chats a talk may go to, follows the chat the talk is in, and carries out what the
// voice asks (send, stop, allow, answer), through the Orca server's own local socket as the `orca` command line does. It exists only
// for a talk the voice route let through, reads only while that talk lasts, and needs no page. The reading and writing code is the
// app's own (chat_pc.generated.mjs, built from src/renderer/src/components/chat-voice/chat-voice-pc.ts).
//
// Rules kept here:
//   - every operation names its chat by key; nothing acts on "the current chat" without being told which;
//   - allow and answer are for the chat the talk is in now, and only for a request that is still the chat's current one;
//   - every write carries the chat's own fence and fingerprint, read fresh just before it;
//   - a command id is carried out once: a repeat gets the first answer, and a write that may have gone out is retried
//     with the same operation id, so the server records it once.
import { randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createConnection } from 'node:net'
import { join } from 'node:path'

const REPLY_LIMIT = 8 * 1024 * 1024
const KEY_PREFIX = 'pc:'
export const chatKeyOf = (sessionId) => `${KEY_PREFIX}${sessionId}`
const sessionOf = (key) =>
  typeof key === 'string' && key.startsWith(KEY_PREFIX) ? key.slice(KEY_PREFIX.length) : null

/** A name for a chat that is not an agent's. What the page sends is used only when it is not the words of one of the chat's own messages. */
export function namedChat(title, snapshot) {
  const name = String(title ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
  const texts = [snapshot?.lastReply, ...(snapshot?.recent ?? []).map((m) => m.text)]
    .map((text) =>
      String(text ?? '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean)
  const fromAMessage = (text) =>
    name.length >= 6 &&
    (text.startsWith(name) || name.startsWith(text.slice(0, Math.min(text.length, 30))))
  return name && !texts.some(fromAMessage) ? name : 'This chat'
}

/** One call to the server on this computer, over its local socket. */
export function createOrcaCaller({ userData, timeoutMs = 15_000 }) {
  return async function call(method, params) {
    const metadata = JSON.parse(await readFile(join(userData, 'orca-runtime.json'), 'utf8'))
    const transport = (metadata.transports ?? [metadata.transport]).find(
      (entry) => entry?.kind === 'named-pipe' || entry?.kind === 'unix'
    )
    if (!transport) {
      throw new Error('no local transport')
    }
    const id = randomUUID()
    return new Promise((resolve, reject) => {
      const socket = createConnection(transport.endpoint)
      let buffer = ''
      let settled = false
      const finish = (fn, value) => {
        if (!settled) {
          settled = true
          socket.destroy()
          fn(value)
        }
      }
      socket.setTimeout(timeoutMs, () => finish(reject, new Error(`${method}: timed out`)))
      socket.setEncoding('utf8')
      socket.on('error', (error) =>
        finish(reject, new Error(`${method}: ${error.code ?? 'socket error'}`))
      )
      socket.on('close', () => finish(reject, new Error(`${method}: closed without a reply`)))
      socket.on('connect', () =>
        socket.write(
          `${JSON.stringify({ id, authToken: metadata.authToken, method, ...(params ? { params } : {}) })}\n`
        )
      )
      socket.on('data', (chunk) => {
        buffer += chunk
        for (let end = buffer.indexOf('\n'); end !== -1; end = buffer.indexOf('\n')) {
          const line = buffer.slice(0, end)
          buffer = buffer.slice(end + 1)
          let reply
          try {
            reply = JSON.parse(line)
          } catch {
            return finish(reject, new Error(`${method}: unreadable reply`))
          }
          if (reply.id === id) {
            if (reply.ok) {
              return finish(resolve, reply.result)
            }
            const error = new Error(`${method}: ${reply.error?.code ?? 'refused'}`)
            error.code = reply.error?.code
            error.detail = reply.error?.message
            return finish(reject, error)
          }
        }
        if (buffer.length > REPLY_LIMIT) {
          finish(reject, new Error(`${method}: reply too large`))
        }
      })
    })
  }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/**
 * `call(method, params)` reaches the server; `app` is the app's own reading and writing code (chat_pc.generated.mjs).
 * A talk is `open`ed once, `attach`ed to another chat when it moves, `close`d when it ends. Nothing is read outside that.
 */
export function createChatBridge({
  call,
  app,
  pollMs = 1000,
  listMs = 5000,
  idleCloseMs = 15_000,
  now = Date.now,
  log = () => {}
}) {
  let talk = null

  const bump = (t) => {
    t.seq += 1
    for (const wake of t.waiters.splice(0)) {
      wake()
    }
  }

  /** Where a talk with no chat named starts: the assistant chat when there is one, else the owner's main Home chat. */
  const defaultKey = (chats) =>
    (
      chats.find((chat) => chat.kind === 'assistant') ??
      chats.find((chat) => chat.kind === 'home' && chat.main) ??
      chats.find((chat) => chat.kind === 'home') ??
      chats[0]
    )?.key ?? ''

  async function readChats(t) {
    const listing = await call('bots.list')
    const entries = []
    const meta = new Map()
    for (const bot of listing.bots ?? []) {
      if (bot.paused) {
        continue
      }
      const tree = await call('bots.chatTree', { botId: bot.id })
      for (const entry of app.listVoiceChatsOf(
        { hostId: bot.hostId ?? 'local', id: bot.id, name: bot.name },
        tree.chats ?? [],
        chatKeyOf
      )) {
        entries.push(entry)
        meta.set(entry.key, { agent: bot.chatAgent ?? bot.agent ?? 'claude' })
      }
    }
    // A chat the talk was started in that is not an agent's (a plain chat in a floor) stays in the list while the talk lasts.
    for (const extra of t.extra.values()) {
      if (!entries.some((entry) => entry.key === extra.key)) {
        entries.push(extra)
        meta.set(extra.key, { agent: 'claude' })
      }
    }
    t.chats = entries
    t.meta = meta
  }

  async function readChat(key) {
    const sessionId = sessionOf(key)
    const entry = talk?.chats.find((chat) => chat.key === key)
    if (!sessionId) {
      throw new Error('unknown chat')
    }
    const result = await call('agentSession.history', { sessionId, direction: 'tail', limit: 75 })
    return app.readVoiceChat(
      result,
      { title: entry?.label ?? 'chat', agent: talk?.meta.get(key)?.agent ?? 'claude' },
      { key, chats: talk?.chats ?? [] }
    )
  }

  async function step(t) {
    if (t.closed || t.stepping) {
      return
    }
    t.stepping = true
    try {
      const began = now()
      if (now() - t.listedAt >= listMs || t.chats.length === 0) {
        await readChats(t)
        t.listedAt = now()
      }
      if (t.closed) {
        return
      }
      const key = t.current
      const read = await readChat(key)
      if (t.closed || t.current !== key) {
        return
      }
      t.latencyMs = now() - began
      t.reads += 1
      if (!same(read.snapshot, t.snapshot)) {
        t.snapshot = read.snapshot
        t.error = null
        bump(t)
      }
    } catch (error) {
      if (!t.closed && t.error !== error.message) {
        t.error = error.message
        log(`chat bridge read failed: ${error.message}`)
        bump(t)
      }
    } finally {
      t.stepping = false
    }
  }

  function begin(key) {
    const t = {
      id: randomBytes(12).toString('hex'),
      current: key,
      seq: 0,
      snapshot: null,
      chats: [],
      meta: new Map(),
      listedAt: 0,
      closed: false,
      stepping: false,
      error: null,
      waiters: [],
      timer: null,
      lastContact: now(),
      commands: new Map(),
      extra: new Map(),
      reads: 0,
      latencyMs: 0
    }
    t.timer = setInterval(() => {
      if (now() - t.lastContact > idleCloseMs) {
        log('chat bridge closed: the voice service stopped asking')
        end(t)
        return
      }
      void step(t)
    }, pollMs)
    t.timer.unref?.()
    return t
  }

  function end(t) {
    if (t.closed) {
      return
    }
    t.closed = true
    clearInterval(t.timer)
    bump(t)
    if (talk === t) {
      talk = null
    }
  }

  const live = (id) => {
    if (!talk || talk.closed || talk.id !== id) {
      throw Object.assign(new Error('no talk'), { status: 409 })
    }
    talk.lastContact = now()
    return talk
  }

  /**
   * Starts reading for a talk that begins in `key` (empty: the default chat). Replaces any earlier talk. `title` names a chat that is
   * not an agent's, such as a plain chat in a floor: it is taken when the chat exists and then stays in the list.
   */
  async function open(key, title = '') {
    if (talk) {
      end(talk)
    }
    const t = begin(key)
    talk = t
    await readChats(t)
    if (!key) {
      t.current = defaultKey(t.chats)
    }
    t.listedAt = now()
    const sessionId = sessionOf(t.current)
    if (sessionId && !t.chats.some((chat) => chat.key === t.current)) {
      try {
        await call('agentSession.history', { sessionId, direction: 'tail', limit: 1 })
        const label = namedChat(title, (await readChat(t.current)).snapshot)
        const entry = {
          key: t.current,
          label,
          title: label,
          kind: 'chat',
          state: 'idle',
          sessionId
        }
        t.extra.set(t.current, entry)
        t.chats.push(entry)
        t.meta.set(t.current, { agent: 'claude' })
      } catch {
        // not a chat of this computer: refused below
      }
    }
    if (!t.chats.some((chat) => chat.key === t.current)) {
      end(t)
      throw Object.assign(new Error('that chat is not in the list'), { status: 404 })
    }
    await step(t)
    if (t.error) {
      end(t)
      throw Object.assign(new Error(t.error), { status: 503 })
    }
    return { talkId: t.id, seq: t.seq, snapshot: t.snapshot, chats: t.chats, current: t.current }
  }

  /** The chats a talk may go to, and the one it starts in, for a screen that shows them before a talk. Starts no reading. */
  async function list() {
    const t = { extra: new Map(), chats: [], meta: new Map() }
    await readChats(t)
    return { chats: t.chats, current: defaultKey(t.chats) }
  }

  /** The talk moves to another chat: the next report is of that chat. */
  async function attach(talkId, key) {
    const t = live(talkId)
    if (!t.chats.some((chat) => chat.key === key)) {
      throw Object.assign(new Error('that chat is not in the list'), { status: 404 })
    }
    t.current = key
    t.snapshot = null
    await step(t)
    return { seq: t.seq, snapshot: t.snapshot, current: t.current }
  }

  /** What changed since `since`: answers at once if something did, else when something does or after `waitMs`. */
  async function latest(talkId, since, waitMs) {
    const t = live(talkId)
    if (t.seq === since && !t.closed) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, Math.min(waitMs, 10_000))
        t.waiters.push(() => {
          clearTimeout(timer)
          resolve()
        })
      })
    }
    if (t.closed) {
      throw Object.assign(new Error('no talk'), { status: 409 })
    }
    t.lastContact = now()
    return {
      seq: t.seq,
      snapshot: t.snapshot,
      current: t.current,
      error: t.error,
      readMs: t.latencyMs
    }
  }

  async function attempt(t, command) {
    const { id, op, chatKey } = command
    const sessionId = sessionOf(chatKey)
    if (!sessionId || !t.chats.some((chat) => chat.key === chatKey)) {
      return { id, ok: false, error: 'That chat is not open in this talk.' }
    }
    // A request or a question belongs to the chat that asked it: only while the talk is in that chat.
    if ((op === 'approve' || op === 'answer') && chatKey !== t.current) {
      return { id, ok: false, error: 'That request belongs to another chat.' }
    }
    const read = await readChat(chatKey)
    let write
    let messageId
    if (op === 'send') {
      if (read.fence === null || typeof command.text !== 'string' || !command.text.trim()) {
        return { id, ok: false, error: 'The chat is not ready.' }
      }
      const operationId = app.newOperationId(randomUUID)
      // A plain send joins the running turn; a queued one waits its turn, and anything sent while a request waits is queued.
      write = app.sendWrite({
        sessionId,
        operationId,
        fence: read.fence,
        text: command.text,
        queue: command.mode === 'queue' || app.chatHoldsRequest(read)
      })
      messageId = write.messageKey
    } else {
      write = app.commandWrite(command, read, sessionId, app.newOperationId(randomUUID))
      if ('refused' in write) {
        return { id, ok: false, error: write.refused }
      }
    }
    return { write, messageId }
  }

  async function perform(t, command) {
    const prepared = await attempt(t, command)
    if (!prepared.write) {
      return prepared
    }
    const { write, messageId } = prepared
    let outcome
    // The same request, with the same operation id and fence, may be sent again after an uncertain failure: the server records it once.
    for (let tries = 0; tries < 2; tries += 1) {
      try {
        outcome = await call(write.method, write.params)
        break
      } catch (error) {
        if (error.code) {
          return { id: command.id, ok: false, error: 'The chat did not accept it.' }
        }
        outcome = null
      }
    }
    if (outcome === null || outcome === undefined) {
      return { id: command.id, ok: false, error: 'That did not go through.' }
    }
    if (outcome.ok === false) {
      return { id: command.id, ok: false, error: 'The chat did not accept it.' }
    }
    return { id: command.id, ok: true, error: '', ...(messageId ? { messageId } : {}) }
  }

  /** Carries out one command, once. The same id again gets the first answer. */
  function command(talkId, body) {
    const t = live(talkId)
    const id = String(body.id ?? '')
    if (!id) {
      return Promise.resolve({ id, ok: false, error: 'No command id.' })
    }
    const known = t.commands.get(id)
    if (known) {
      return known
    }
    const running = perform(t, { ...body, id }).catch(() => ({
      id,
      ok: false,
      error: 'That did not go through.'
    }))
    t.commands.set(id, running)
    // Only the newest are kept; a finished talk keeps none.
    for (const old of [...t.commands.keys()].slice(0, -200)) {
      t.commands.delete(old)
    }
    return running
  }

  function close(talkId) {
    if (talk && talk.id === talkId) {
      end(talk)
    }
  }

  return {
    open,
    list,
    attach,
    latest,
    command,
    close,
    /** For tests and measurements. */
    stats: () => (talk ? { reads: talk.reads, readMs: talk.latencyMs, seq: talk.seq } : null),
    active: () => talk !== null
  }
}

/** The loopback face of the bridge, for the voice service (bot.py): one bearer token, JSON in and out, nothing public. */
export async function startBridgeServer({ bridge, token, log = () => {} }) {
  const server = createServer((req, res) => {
    void (async () => {
      const send = (status, body) => {
        res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        res.end(JSON.stringify(body))
      }
      if (req.headers.authorization !== `Bearer ${token}` || req.method !== 'POST') {
        return send(403, { error: 'refused' })
      }
      let text = ''
      for await (const part of req) {
        text += part
        if (text.length > 400_000) {
          return send(413, { error: 'too large' })
        }
      }
      let body
      try {
        body = text ? JSON.parse(text) : {}
      } catch {
        return send(400, { error: 'unreadable' })
      }
      try {
        switch (req.url) {
          case '/bridge/open':
            return send(200, await bridge.open(String(body.key ?? ''), String(body.title ?? '')))
          case '/bridge/list':
            return send(200, await bridge.list())
          case '/bridge/attach':
            return send(200, await bridge.attach(String(body.talkId), String(body.key ?? '')))
          case '/bridge/latest':
            return send(
              200,
              await bridge.latest(
                String(body.talkId),
                Number(body.since ?? 0),
                Number(body.waitMs ?? 2000)
              )
            )
          case '/bridge/command':
            return send(200, await bridge.command(String(body.talkId), body.command ?? {}))
          case '/bridge/close':
            bridge.close(String(body.talkId))
            return send(200, { ok: true })
          default:
            return send(404, { error: 'unknown' })
        }
      } catch (error) {
        log(`bridge ${req.url}: ${error.message}`)
        return send(error.status ?? 500, { error: error.message })
      }
    })()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { port: server.address().port, stop: () => server.close() }
}
