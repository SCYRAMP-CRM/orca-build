// The voice's reply connector when Orca itself lends the Claude subscription (runner.mjs --claude-from-orca). Same loopback,
// bearer-token, OpenAI-style face as haiku_adapter.mjs, but it holds no Claude token and starts no Claude process: it asks the Orca
// server on this computer, over the server's own socket, to run each reply (voiceClaude.* methods) and reads the words back.
// The signed-in owner's subscription is borrowed, renewed and handed back by Orca's own lease code; nothing here can see the token.
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createConnection } from 'node:net'
import path from 'node:path'

const REPLY_LIMIT = 4 * 1024 * 1024
const MODEL = 'claude-haiku-5-5'

/** One call to the Orca server on this computer, as the orca command line makes it. */
export function createOrcaCaller({ userData, timeoutMs = 25_000 }) {
  return async function call(method, params, signal) {
    const metadata = JSON.parse(await readFile(path.join(userData, 'orca-runtime.json'), 'utf8'))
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
      const fail = (reason) => {
        socket.destroy()
        reject(new Error(`${method}: ${reason}`))
      }
      signal?.addEventListener('abort', () => fail('cancelled'), { once: true })
      socket.setTimeout(timeoutMs, () => fail('timed out'))
      socket.setEncoding('utf8')
      socket.on('error', (error) => fail(error.code ?? 'socket error'))
      socket.on('close', () => reject(new Error(`${method}: closed without a reply`)))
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
            return fail('unreadable reply')
          }
          if (reply.id === id) {
            socket.end()
            return reply.ok
              ? resolve(reply.result)
              : reject(new Error(`${method}: ${reply.error?.code ?? 'refused'}`))
          }
        }
        if (buffer.length > REPLY_LIMIT) {
          fail('reply too large')
        }
      })
    })
  }
}

/** An answer meant to be heard as it is (409), not a fault of this connector (502). */
class Plain extends Error {
  constructor(message, code, cause) {
    super(message)
    this.code = code
    // The server's name for why no subscription could be had (voiceClaude.start), passed on to the voice.
    this.cause = cause
  }
}

/** The words Orca's server uses when the open conversation is gone or was never opened (see voice-claude-talks.ts). */
const NOT_OPEN_WORDS = ['The conversation is not open', 'There is no talk to answer for']
const isNotOpenWords = (words) => NOT_OPEN_WORDS.some((start) => String(words).startsWith(start))

export async function startAdapter({
  port,
  token,
  work,
  userData,
  call = createOrcaCaller({ userData }),
  // Whether a call is going on (the call server's own health); the talk is handed back a little after it ends.
  callOn = async () => true,
  // How much Claude thinks before it speaks ('low', 'medium', 'high'); read for every reply, so a change needs no restart.
  effort = () => undefined,
  // Which Claude answers (haiku, sonnet, opus or a full id; never Fable), read when the conversation opens.
  model = () => undefined,
  askMs = 4000,
  endAfterMs = 20_000,
  // The server gives this to the voice service it starts itself; with it the owner's call can take a talk another program holds.
  serviceKey = process.env.ORCA_VOICE_SERVICE_KEY,
  // Kinds of takeover and refusal for the voice service's log: fixed words only.
  log = () => {}
}) {
  // This run of the voice service, so the server can tell its own talk from another program's.
  const service = randomBytes(9).toString('hex')
  let turnedAway = 0
  let talkId = null
  let stopped = ''
  let lastCall = Date.now()
  let starting = null
  // The one conversation kept open for the call (/v1/live/*): the talk it was opened for, and the answer now being written.
  let liveTalk = null
  let liveReply = null
  // The live question that is still being handed to Orca (its replyId is not known yet): an interrupt that comes now must wait for it and cancel it.
  let liveStart = null

  const textOf = (content) =>
    typeof content === 'string' ? content : (content || []).map((part) => part.text || '').join(' ')

  const effortNow = () => {
    const level = effort()
    return ['low', 'medium', 'high'].includes(level) ? { effort: level } : {}
  }

  const MODEL_IDS = {
    haiku: 'claude-haiku-5-5',
    sonnet: 'claude-sonnet-5-6',
    opus: 'claude-opus-5-6'
  }
  /** A family name or a full id for the voice's model; anything else (and every Fable) is left out, which means Haiku. */
  const modelId = (name) => {
    const id = MODEL_IDS[String(name ?? '').toLowerCase()] ?? String(name ?? '')
    return /^claude-(haiku|sonnet|opus)-[0-9-]+$/.test(id) ? id : undefined
  }
  const modelNow = () => {
    const id = modelId(model())
    return id ? { model: id } : {}
  }

  const systemOf = (messages) =>
    messages
      .filter((m) => m.role === 'system' || m.role === 'developer')
      .map((m) => textOf(m.content))
      .join('\n\n')
      .slice(0, 24000) ||
    'You are a helpful voice assistant. Answer briefly in plain spoken language.'

  // A reply prepared while the person is still speaking: Orca has started the Claude process and holds it until the words come.
  let held = null
  const HELD_MS = 15_000
  const heldFor = (system) =>
    held && held.system === system && Date.now() - held.at < HELD_MS ? held : null

  /** Starts (or keeps) the held reply for this system text. Never throws: a failed preparation just means no head start. */
  async function prepare(system) {
    if (heldFor(system)) {
      return true
    }
    held = null
    try {
      const talk = await ensureTalk()
      const asked = await call('voiceClaude.ask', { talkId: talk, system, ...effortNow() })
      if (asked.refused) {
        return false
      }
      held = { system, talk, replyId: asked.replyId, at: Date.now() }
      return true
    } catch {
      return false
    }
  }

  async function endTalk() {
    const id = talkId
    talkId = null
    liveTalk = null
    liveReply = null
    if (id) {
      await call('voiceClaude.end', { talkId: id }).catch(() => {})
    }
  }

  /** A talk, started when the first reply of a call is wanted; a refused start is said in plain words. */
  async function ensureTalk() {
    if (talkId) {
      return talkId
    }
    starting ??= call('voiceClaude.start', { service, ...(serviceKey ? { serviceKey } : {}) })
      .then((started) => {
        if (!started.ok) {
          throw new Plain(started.message, undefined, started.cause)
        }
        talkId = started.talkId
        stopped = ''
        turnedAway = 0
        return talkId
      })
      .finally(() => {
        starting = null
      })
    return starting
  }

  // Keeps the talk alive (the server hands a talk back when nobody asks about it), learns of a stop, and ends the talk after the call.
  const watch = setInterval(async () => {
    if (!talkId) {
      return
    }
    try {
      if (await callOn()) {
        lastCall = Date.now()
      } else if (Date.now() - lastCall > endAfterMs) {
        return void (await endTalk())
      }
      const status = await call('voiceClaude.status', { talkId })
      if ((status.refused ?? 0) > turnedAway) {
        turnedAway = status.refused
        log(`talk: another program asked for the voice during this call and was refused (${turnedAway} so far)`)
      }
      if (status.state !== 'active') {
        log(
          /another device/.test(status.message)
            ? 'talk: taken over by a call the owner started elsewhere'
            : 'talk: stopped by the server'
        )
        stopped = status.message
        talkId = null
        liveTalk = null
      }
    } catch {
      // Orca did not answer: try again at the next beat; the server hands the talk back if this goes on.
    }
  }, askMs)
  watch.unref?.()

  const server = createServer((req, res) => {
    const reply = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (
      req.headers.host !== `127.0.0.1:${port}` ||
      req.headers.authorization !== `Bearer ${token}`
    ) {
      return reply(403, { error: { message: 'forbidden' } })
    }
    if (req.method === 'GET' && req.url === '/v1/models') {
      return reply(200, { object: 'list', data: [{ id: MODEL, object: 'model' }] })
    }
    if (req.method === 'POST' && req.url === '/v1/prepare') {
      let text = ''
      req.on('data', (d) => {
        text += d
        if (text.length > 400000) {
          req.destroy()
        }
      })
      req.on('end', async () => {
        let messages = []
        try {
          messages = JSON.parse(text).messages || []
        } catch {
          return reply(400, { error: { message: 'bad json' } })
        }
        reply(200, { ok: await prepare(systemOf(messages)) })
      })
      return
    }
    const readJson = (then) => {
      let body = ''
      req.on('data', (d) => {
        body += d
        if (body.length > 400000) {
          req.destroy()
        }
      })
      req.on('end', () => {
        let parsed
        try {
          parsed = JSON.parse(body || '{}')
        } catch {
          return reply(400, { error: { message: 'bad json' } })
        }
        void then(parsed)
      })
    }
    // The open conversation (/v1/live/*): the instructions and the chat go in once, then each turn adds only what is new.
    if (req.method === 'POST' && req.url?.startsWith('/v1/live/')) {
      const action = req.url.slice('/v1/live/'.length)
      if (!['open', 'turn', 'note', 'interrupt', 'close', 'model'].includes(action)) {
        return reply(404, { error: { message: 'not found' } })
      }
      return readJson((parsed) => live(action, parsed, req, res, reply))
    }
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      return reply(404, { error: { message: 'not found' } })
    }
    readJson((request) => {
      const messages = request.messages || []
      const system = systemOf(messages)
      const turns = messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(-20)
        .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${textOf(m.content)}`)
        .join('\n')
      const closing =
        request.metadata?.kind === 'event'
          ? 'Reply with only the one or two spoken sentences that report what happened. No instruction lines.'
          : 'Reply with only your next spoken answer to the last user message.'
      const prompt = `Conversation so far:\n${turns}\n\n${closing}`.slice(-20000)
      return answerAs(req, res, reply, request.stream, async () => {
        lastCall = Date.now()
        const talk = await ensureTalk()
        const ready = heldFor(system)
        held = null
        let asked =
          ready && ready.talk === talk
            ? await call('voiceClaude.ask', { talkId: talk, replyId: ready.replyId, prompt }).catch(
                () => null
              )
            : null
        if (!asked || asked.refused) {
          // Nothing was prepared, or its time ran out: the ordinary way.
          asked = await call('voiceClaude.ask', { talkId: talk, system, prompt, ...effortNow() })
        }
        if (asked.refused) {
          stopped = asked.refused
          talkId = null
          throw new Plain(asked.refused)
        }
        return { talk, replyId: asked.replyId }
      })
    })
  })

  /** Words the server refused that mean "this conversation is gone": the caller opens it again and asks once more. */
  const refusal = (words) =>
    isNotOpenWords(words) ? new Plain(words, 'not_open') : new Plain(words)

  async function live(action, parsed, req, res, reply) {
    try {
      if (action === 'open') {
        lastCall = Date.now()
        const talk = await ensureTalk()
        const opened = await call('voiceClaude.open', {
          talkId: talk,
          system: String(parsed.system ?? '').slice(0, 24000),
          first: String(parsed.first ?? ''),
          ...effortNow(),
          // The call's own choice (the page's), else the setting: a full id or a family name, never Fable.
          ...(modelId(parsed.model) ? { model: modelId(parsed.model) } : modelNow())
        })
        if (opened.refused) {
          stopped = opened.refused
          talkId = null
          throw refusal(opened.refused)
        }
        liveTalk = talk
        liveReply = null
        return reply(200, { ok: true })
      }
      if (action === 'close') {
        await endTalk()
        return reply(200, { ok: true })
      }
      // Every other call is for the conversation that was opened, on the talk it was opened for.
      if (!liveTalk || liveTalk !== talkId) {
        throw new Plain(stopped || 'The conversation is not open.', 'not_open')
      }
      lastCall = Date.now()
      if (action === 'model') {
        // From the next answer on; the answer says which model is in force, so a switch that failed is told as it is.
        const id = modelId(parsed.model)
        if (!id) {
          throw new Plain('That model is not offered for the voice.')
        }
        const done = await call('voiceClaude.model', { talkId: liveTalk, model: id })
        if (done.refused) {
          throw refusal(done.refused)
        }
        return reply(200, { ok: true, model: done.model, changed: done.changed })
      }
      if (action === 'note') {
        await call('voiceClaude.note', { talkId: liveTalk, text: String(parsed.text ?? '') })
        return reply(200, { ok: true })
      }
      if (action === 'interrupt') {
        // Answers only once Orca has stopped the answer, so the next turn cannot meet the old one.
        const replyId = liveReply
        liveReply = null
        const starting = liveStart
        liveStart = null
        if (starting) {
          // The question was cut before Orca had named its reply (the cut came at 0 to a few hundred ms): wait for the name, then stop that reply.
          const said = await starting.catch(() => null)
          if (said?.replyId) {
            await call('voiceClaude.cancel', { talkId: liveTalk, replyId: said.replyId })
          }
        } else if (replyId) {
          await call('voiceClaude.cancel', { talkId: liveTalk, replyId })
        }
        return reply(200, { ok: true })
      }
      return answerAs(req, res, reply, true, async () => {
        const talk = liveTalk
        const saying = call('voiceClaude.say', { talkId: talk, text: String(parsed.text ?? '') })
        liveStart = saying
        let said
        try {
          said = await saying
        } finally {
          if (liveStart === saying) {
            liveStart = null
          }
        }
        if (said.refused) {
          if (!isNotOpenWords(said.refused)) {
            stopped = said.refused
            talkId = null
            liveTalk = null
          }
          throw refusal(said.refused)
        }
        liveReply = said.replyId
        return { talk, replyId: said.replyId }
      })
    } catch (error) {
      if (!res.headersSent) {
        reply(
          error instanceof Plain ? 409 : 502,
          { error: { message: error.message, ...(error.code ? { code: error.code } : {}), ...(error.cause && error instanceof Plain ? { cause: error.cause } : {}) } }
        )
      }
    }
  }

  /** Starts a reply with `start`, then streams its words as they grow (or answers whole when `stream` is off). */
  async function answerAs(req, res, reply, stream, start) {
    const controller = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) {
        controller.abort()
      }
    }) // interrupted by new speech
    const id = `chatcmpl-${Date.now()}`
    const chunk = (delta, finish = null) =>
      res.write(
        `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
      )
    let replyId = null
    let talk = null
    try {
      ;({ talk, replyId } = await start())
      let text = ''
      let after = 0
      let open = false
      const begin = () => {
        if (open) {
          return
        }
        open = true
        if (stream) {
          res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
          chunk({ role: 'assistant', content: '' })
        }
      }
      for (;;) {
        const part = await call('voiceClaude.read', { talkId: talk, replyId, after }, controller.signal)
        if (part.text) {
          begin()
          text += part.text
          if (stream) {
            chunk({ content: part.text })
          }
        }
        after = part.next
        if (part.error) {
          if (part.error.plain) {
            stopped = part.error.message
            if (open && stream) {
              // Words already went out: the rest is the reason, said as it is.
              chunk({ content: ` ${part.error.message}` })
              chunk({}, 'stop')
              return void res.end('data: [DONE]\n\n')
            }
            throw refusal(part.error.message)
          }
          throw new Error(part.error.message)
        }
        if (part.done) {
          break
        }
      }
      if (liveReply === replyId) {
        liveReply = null
      }
      if (!stream) {
        return reply(200, {
          id,
          object: 'chat.completion',
          created: Math.floor(Date.now() / 1000),
          model: MODEL,
          choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
        })
      }
      begin()
      chunk({}, 'stop')
      res.end('data: [DONE]\n\n')
    } catch (error) {
      if (controller.signal.aborted) {
        if (talk && replyId) {
          void call('voiceClaude.cancel', { talkId: talk, replyId }).catch(() => {})
        }
        return
      }
      if (res.headersSent) {
        res.end()
      } else {
        reply(error instanceof Plain ? 409 : 502, {
          error: { message: error.message, ...(error.code ? { code: error.code } : {}), ...(error.cause && error instanceof Plain ? { cause: error.cause } : {}) }
        })
      }
    }
  }

  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  return {
    server,
    // The runner hands tokens to the Claude-on-this-computer connector only; this one never holds one.
    setToken: () => {},
    end: async () => {
      clearInterval(watch)
      await endTalk()
    }
  }
}
