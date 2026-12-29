// The voice's reply connector when the owner's own Claude API key answers (item 357, part 1, step 7). OFF unless runner.mjs is told
// "voiceWay": "api". It offers the same loopback, bearer-token addresses as build_claude_adapter.mjs, so live.py does not change:
//   GET  /v1/models, GET /v1/way, POST /v1/prepare, POST /v1/chat/completions (one reply from whole messages)
//   POST /v1/live/open {system, first}   /turn {text} (streamed)   /note {text}   /interrupt   /close
// It is plain fetch to https://api.anthropic.com/v1/messages (no SDK: no new package). Fields sent, from Anthropic's documents of 29 Dec 2026:
//   headers x-api-key, anthropic-version (2026-10-21, the current one), content-type
//   body    model, max_tokens, stream: true, system: [{type: text, text, cache_control: {type: ephemeral, ttl: 1h}}], messages,
//           output_config: {effort}, and for Haiku 5.5 thinking: {type: disabled} (allowed at effort high or lower; Sonnet 5.6 and Opus 5.6
//           reject it, so for them the field is left out). No temperature, top_p or top_k (removed in 2026-10-21), no tools, no beta header.
// The conversation only ever grows at the end: earlier messages are never changed, and every content block that came back is sent back
// unchanged. The 1 hour cache mark sits on the system text and on the last block of the last user message.
// The key comes from api_key.mjs (Windows-encrypted file) and stays in memory. Nothing is logged: numbers only, in memory.
import { createServer } from 'node:http'
import { readApiKey } from './api_key.mjs'
import { CACHE, applyFrame, blockOut, textBlock, withMark } from './api_blocks.mjs'
import { costOf, createBudget } from './api_cost.mjs'
import { Fault, STICKY, WORDS, classify } from './api_words.mjs'
import { writer } from './api_wire.mjs'

export { WORDS, classify, costOf, createBudget, Fault }

export const API_BASE = 'https://api.anthropic.com'
export const API_VERSION = '2026-10-21'
const BODY_LIMIT = 2 * 1024 * 1024
const MODELS = {
  haiku: 'claude-haiku-5-5',
  sonnet: 'claude-sonnet-5-6',
  opus: 'claude-opus-5-6'
}
const MODEL_ID = /^claude-(haiku|sonnet|opus)-[0-9-]+$/ // never Fable

export async function startAdapter({
  port,
  token,
  // Unused here; kept so the runner can start every connector the same way.
  work: _work,
  userData: _userData,
  callOn = async () => true,
  // "replyEffort" in voice.json, read when a conversation is opened and then kept for the call (changing it would spoil the cache).
  effort = () => undefined,
  // "voiceModel" in voice.json: haiku, sonnet, opus or a full id; read for every reply, so a change applies from the next reply.
  model = () => 'haiku',
  // 'disabled' (default; Haiku 5.5 only) or 'omit'. Sonnet 5.6 and Opus 5.6 always omit it.
  thinking = () => 'disabled',
  // Reads the owner's key; replaceable for tests. Called when a conversation opens, never per reply.
  readKey = readApiKey,
  apiBase = API_BASE,
  apiVersion = API_VERSION,
  fetchImpl = fetch,
  // {maxReplies, maxUsd, file}: a hard stop. Without it there is no stop of ours (the account's own limits still apply).
  budget: budgetOptions,
  // Told the kind of every failure of this way (only the kind, a word like 'bad_key'). The runner may act on it when "voiceFallback" allows;
  // this connector itself never changes to another way.
  onFault = () => {},
  maxTokens = 1024,
  // (a value or a function) Read the chat once when the conversation opens (one short request that is thrown away), so the first real turn finds it cached.
  readAhead = true,
  firstByteMs = 30_000,
  idleMs = 30_000,
  endAfterMs = 20_000,
  askMs = 4000,
  now = () => performance.now()
}) {
  const budget = createBudget(budgetOptions)
  let key = null
  let conv = null // {system, first, effort, messages: [{role, content: [block]}], notes: [text], active}
  let blocked = null // a fault that will repeat: the next reply says it at once, without asking the API
  let lastCall = Date.now()
  const stats = []

  const keep = (entry) => {
    stats.push(entry)
    stats.splice(0, Math.max(0, stats.length - 200))
  }

  const modelNow = () => {
    const wanted = String(model() ?? 'haiku')
    return MODELS[wanted] ?? (MODEL_ID.test(wanted) ? wanted : MODELS.haiku)
  }
  const effortAtOpen = () => (['low', 'medium', 'high'].includes(effort()) ? effort() : 'low')
  const thinkingFor = (id) =>
    id.includes('haiku') && thinking() === 'disabled' ? { thinking: { type: 'disabled' } } : {}

  async function ensureKey() {
    if (key) {
      return key
    }
    const got = await readKey()
    if (!got.ok) {
      throw new Fault(got.code)
    }
    key = got.key
    return key
  }

  /** One streamed request. Returns what came; throws Fault for a failure meant to be said. `onText` hears each piece of words. */
  async function request({ system, messages, effortLevel, signal, onText }) {
    const id = modelNow()
    const apiKey = await ensureKey() // before any money is held: a missing key costs nothing
    const body = {
      model: id,
      // Thinking counts toward max_tokens, so with it on there is more room.
      max_tokens: thinkingFor(id).thinking ? maxTokens : Math.max(maxTokens, 2048),
      stream: true,
      system: [{ type: 'text', text: system, cache_control: CACHE }],
      messages: withMark(messages),
      output_config: { effort: effortLevel },
      ...thinkingFor(id)
    }
    const payload = JSON.stringify(body)
    // The worst this request can cost, held from the allowance first: input at the dearest rate, every output token used.
    const worst = costOf(id, {
      cache_creation_input_tokens: Math.ceil(payload.length / 2.2),
      output_tokens: body.max_tokens
    })
    const held = budget.reserve(worst)
    const started = now()
    const result = {
      blocks: [],
      stop: null,
      stopDetails: null,
      usage: {},
      firstMs: null,
      aborted: false,
      started: false
    }
    const link = new AbortController()
    let timer = null
    let slow = false
    const arm = (ms) => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        slow = true
        link.abort()
      }, ms)
    }
    const stop = () => link.abort()
    signal?.addEventListener('abort', stop, { once: true })
    const finish = (fault) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
      // Real usage when it came. A request that was never accepted costs nothing; one cut off before its usage came stays charged at the worst.
      const known = result.usage.input_tokens !== undefined
      const real = known ? costOf(id, result.usage) : result.started ? worst : 0
      budget.settle(held, real)
      keep({
        kind: fault?.kind ?? (result.aborted ? 'cut' : (result.stop ?? 'ok')),
        model: id,
        firstMs: result.firstMs === null ? null : Math.round(result.firstMs),
        totalMs: Math.round(now() - started),
        input: result.usage.input_tokens ?? null,
        cacheRead: result.usage.cache_read_input_tokens ?? null,
        cacheWrite: result.usage.cache_creation_input_tokens ?? null,
        output: result.usage.output_tokens ?? null,
        usd: Number(real.toFixed(6))
      })
    }
    try {
      arm(firstByteMs)
      let response
      try {
        response = await fetchImpl(`${apiBase}/v1/messages`, {
          method: 'POST',
          headers: {
            'x-api-key': apiKey,
            'anthropic-version': apiVersion,
            'content-type': 'application/json',
            accept: 'text/event-stream'
          },
          body: payload,
          signal: link.signal
        })
      } catch (error) {
        if (error instanceof Fault) {
          throw error
        }
        if (signal?.aborted) {
          result.aborted = true
          return result
        }
        throw new Fault(slow ? 'slow' : 'network')
      }
      if (!response.ok) {
        let parsed = null
        try {
          parsed = await response.json()
        } catch {
          // Not JSON.
        }
        throw new Fault(classify(response.status, parsed), response.status)
      }
      result.started = true
      const decoder = new TextDecoder()
      let pending = ''
      const take = (frame) => applyFrame(result, frame, { now, started, hear: onText })
      const reader = response.body.getReader()
      arm(idleMs)
      for (;;) {
        let chunk
        try {
          chunk = await reader.read()
        } catch {
          if (signal?.aborted) {
            result.aborted = true
            break
          }
          throw new Fault(slow ? 'slow' : 'network')
        }
        if (chunk.done) {
          break
        }
        arm(idleMs)
        pending += decoder.decode(chunk.value, { stream: true })
        for (let at = pending.search(/\r?\n\r?\n/); at !== -1; at = pending.search(/\r?\n\r?\n/)) {
          const frame = pending.slice(0, at)
          pending = pending.slice(at).replace(/^\r?\n\r?\n/, '')
          take(frame)
        }
      }
      if (!result.aborted && result.stop === null) {
        throw new Fault('network') // the stream ended without its last event
      }
      finish(null)
      return result
    } catch (error) {
      const fault = error instanceof Fault ? error : new Fault('server')
      fault.partial = result // what came before it failed, so words already heard are kept
      finish(fault)
      throw fault
    }
  }

  // --- the open conversation --------------------------------------------------------------------------------------------------------

  async function openConversation(system, first) {
    await stopActive()
    conv = null
    blocked = null
    key = null // read again: the owner may have saved another one since
    const next = { system, first, effort: effortAtOpen(), messages: [], notes: [], active: null }
    await ensureKey()
    if ((typeof readAhead === 'function' ? readAhead() : readAhead) && first.trim()) {
      const user = {
        role: 'user',
        content: [
          textBlock(
            `${first}\n\n(You have now read the chat. Reply with only the one word: ready.)`
          )
        ]
      }
      const got = await request({ system, messages: [user], effortLevel: next.effort })
      if (got.stop === 'refusal') {
        throw new Fault('refusal')
      }
      const out = got.blocks.map(blockOut).filter(Boolean)
      if (!out.length) {
        throw new Fault('server')
      }
      next.messages.push(user, { role: 'assistant', content: out })
    } else if (first.trim()) {
      next.firstPending = first
    }
    conv = next
  }

  async function stopActive() {
    const turn = conv?.active
    if (turn) {
      turn.controller.abort()
      await turn.done
    }
  }

  /** Runs one turn of the open conversation, calling `onText` for each piece of words. Returns what to say after the words, if anything. */
  async function liveTurn(text, onText, turn) {
    const blocks = []
    if (conv.firstPending) {
      blocks.push(textBlock(conv.firstPending))
    }
    const notes = conv.notes.splice(0)
    for (const n of notes) {
      blocks.push(textBlock(`(Told to you, not a question: ${n})`))
    }
    blocks.push(textBlock(text))
    const added = { role: 'user', content: blocks }
    const sentFirst = conv.firstPending
    conv.firstPending = null
    const last = conv.messages.at(-1)
    const merged = last?.role === 'user' // normally never: a turn that got no words is taken back
    if (merged) {
      last.content.push(...blocks)
    } else {
      conv.messages.push(added)
    }
    const undo = () => {
      if (merged) {
        last.content.length -= blocks.length
      } else {
        conv.messages.pop()
      }
      conv.notes.unshift(...notes)
      conv.firstPending = sentFirst
    }
    let got
    try {
      got = await request({
        system: conv.system,
        messages: conv.messages,
        effortLevel: conv.effort,
        signal: turn.controller.signal,
        onText: (piece) => {
          turn.heard = true
          onText(piece)
        }
      })
    } catch (error) {
      const heard = (error.partial?.blocks ?? []).map(blockOut).filter(Boolean)
      if (turn.heard && heard.length) {
        conv.messages.push({ role: 'assistant', content: heard }) // the words that were said stay in the conversation
      } else {
        undo()
      }
      throw error
    }
    const words = got.blocks.some((b) => b.type === 'text' && b.text.trim())
    if (got.stop === 'refusal') {
      // The declined turn is taken out of the conversation, or every later reply from it would be declined too.
      undo()
      return { fault: 'refusal' }
    }
    const out = got.blocks.map(blockOut).filter(Boolean)
    if (!words) {
      undo()
      return got.aborted
        ? { cut: true }
        : { fault: got.stop === 'max_tokens' ? 'no_room' : 'server' }
    }
    conv.messages.push({ role: 'assistant', content: out })
    return {}
  }

  // --- HTTP ---------------------------------------------------------------------------------------------------------------------

  const server = createServer((req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'x-voice-way': 'api' })
      res.end(JSON.stringify(body))
    }
    if (
      req.headers.host !== `127.0.0.1:${port}` ||
      req.headers.authorization !== `Bearer ${token}`
    ) {
      return send(403, { error: { message: 'forbidden' } })
    }
    const url = (req.url ?? '').split('?')[0]
    if (req.method === 'GET' && url === '/v1/models') {
      return send(200, { object: 'list', data: [{ id: modelNow(), object: 'model' }] })
    }
    if (req.method === 'GET' && url === '/v1/way') {
      return send(200, describe())
    }
    if (req.method !== 'POST') {
      return send(404, { error: { message: 'not found' } })
    }
    let text = ''
    req.on('data', (d) => {
      text += d
      if (text.length > BODY_LIMIT) {
        req.destroy()
      }
    })
    req.on('end', () => {
      let parsed
      try {
        parsed = text ? JSON.parse(text) : {}
      } catch {
        return send(400, { error: { message: 'bad json' } })
      }
      lastCall = Date.now()
      if (url === '/v1/prepare') {
        // Nothing is prepared ahead on this way (that would cost money); the answer starts when the words come.
        return send(200, { ok: true })
      }
      if (url === '/v1/chat/completions') {
        return void whole(parsed, req, res, send)
      }
      if (url.startsWith('/v1/live/')) {
        return void live(url.slice('/v1/live/'.length), parsed, req, res, send)
      }
      send(404, { error: { message: 'not found' } })
    })
  })

  const sayFault = (send, fault) =>
    send(fault instanceof Fault ? 409 : 502, {
      error: {
        message: fault instanceof Fault ? fault.message : WORDS.server,
        ...(fault.kind ? { code: fault.kind } : {})
      }
    })

  async function live(action, parsed, req, res, send) {
    try {
      if (action === 'open') {
        await openConversation(
          String(parsed.system ?? '').slice(0, 24_000),
          String(parsed.first ?? '')
        )
        return send(200, { ok: true })
      }
      if (action === 'close') {
        await stopActive()
        conv = null
        key = null
        blocked = null
        return send(200, { ok: true })
      }
      if (!conv) {
        throw new Fault('not_open')
      }
      if (action === 'note') {
        const noted = String(parsed.text ?? '').trim()
        if (noted) {
          conv.notes.push(noted.slice(0, 4000))
        }
        return send(200, { ok: true })
      }
      if (action === 'interrupt') {
        // Answers only once the request is aborted and its words are kept, so the next turn cannot meet the old one.
        await stopActive()
        return send(200, { ok: true })
      }
      if (action !== 'turn') {
        return send(404, { error: { message: 'not found' } })
      }
      if (blocked) {
        throw blocked
      }
      await stopActive()
      const w = writer(res, true, modelNow)
      const turn = { controller: new AbortController(), heard: false, done: null }
      turn.done = new Promise((resolve) => {
        turn.finish = resolve
      })
      const mine = conv
      mine.active = turn
      res.on('close', () => {
        if (!res.writableEnded) {
          turn.controller.abort() // the caller went away: new speech
        }
      })
      try {
        const outcome = await liveTurn(String(parsed.text ?? ''), (piece) => w.word(piece), turn)
        if (outcome.cut) {
          return void (res.writableEnded || res.destroyed ? null : w.end())
        }
        if (outcome.fault) {
          const fault = new Fault(outcome.fault)
          return w.open ? w.endWith(fault.message) : sayFault(send, fault)
        }
        w.end()
      } catch (error) {
        if (error instanceof Fault) {
          error.reported = true // the outer handler must not tell the runner twice
          onFault(error.kind)
        }
        if (error instanceof Fault && STICKY.has(error.kind)) {
          blocked = error
          if (error.kind === 'bad_key') {
            key = null
          }
        }
        if (res.headersSent) {
          return w.endWith(error instanceof Fault ? error.message : WORDS.server)
        }
        throw error
      } finally {
        mine.active = null
        turn.finish()
      }
    } catch (error) {
      if (!res.headersSent) {
        if (error instanceof Fault && !error.reported && error.kind !== 'not_open') {
          onFault(error.kind)
        }
        sayFault(send, error)
      }
    }
  }

  /** One reply from whole messages (live.py's older way, and the fallback for a caller that does not know /v1/live). Keeps nothing. */
  async function whole(request_, req, res, send) {
    const messages = request_.messages ?? []
    const textOf = (c) => (typeof c === 'string' ? c : (c ?? []).map((p) => p.text ?? '').join(' '))
    const system =
      messages
        .filter((m) => m.role === 'system' || m.role === 'developer')
        .map((m) => textOf(m.content))
        .join('\n\n')
        .slice(0, 24_000) ||
      'You are a helpful voice assistant. Answer briefly in plain spoken language.'
    const turns = []
    for (const m of messages.filter((x) => x.role === 'user' || x.role === 'assistant')) {
      const words = textOf(m.content)
      if (!words.trim()) {
        continue
      }
      if (turns.at(-1)?.role === m.role) {
        turns.at(-1).content[0].text += `\n${words}`
      } else {
        turns.push({ role: m.role, content: [textBlock(words)] })
      }
    }
    while (turns.length && turns[0].role !== 'user') {
      turns.shift()
    }
    while (turns.length && turns.at(-1).role !== 'user') {
      turns.pop()
    }
    if (!turns.length) {
      return send(400, { error: { message: 'no user message' } })
    }
    if (request_.metadata?.kind === 'event') {
      turns
        .at(-1)
        .content.push(
          textBlock(
            'Reply with only the one or two spoken sentences that report what happened. No instruction lines.'
          )
        )
    }
    const controller = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) {
        controller.abort()
      }
    })
    const w = writer(res, Boolean(request_.stream), modelNow)
    let collected = ''
    try {
      if (blocked) {
        throw blocked
      }
      const got = await request({
        system,
        messages: turns,
        effortLevel: effortAtOpen(),
        signal: controller.signal,
        onText: (piece) => {
          collected += piece
          w.word(piece)
        }
      })
      if (got.aborted) {
        return
      }
      if (got.stop === 'refusal') {
        return w.open ? w.endWith(WORDS.refusal) : sayFault(send, new Fault('refusal'))
      }
      if (request_.stream) {
        return w.end()
      }
      send(200, {
        id: `chatcmpl-${Date.now()}`,
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: modelNow(),
        choices: [
          { index: 0, message: { role: 'assistant', content: collected }, finish_reason: 'stop' }
        ],
        usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
      })
    } catch (error) {
      if (error instanceof Fault) {
        onFault(error.kind)
      }
      if (error instanceof Fault && STICKY.has(error.kind)) {
        blocked = error
      }
      if (res.headersSent) {
        return w.endWith(error instanceof Fault ? error.message : WORDS.server)
      }
      sayFault(send, error)
    }
  }

  const describe = () => ({
    way: 'api',
    model: modelNow(),
    effort: conv?.effort ?? effortAtOpen(),
    thinking: modelNow().includes('haiku') && thinking() === 'disabled' ? 'disabled' : 'default',
    open: Boolean(conv),
    applies: 'next reply',
    budget: budget.snapshot(),
    stopped: blocked?.kind ?? null
  })

  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))

  // The conversation is handed back a little after the call ends, so a forgotten one does not hold anything.
  const watch = setInterval(async () => {
    if (!conv) {
      return
    }
    try {
      if (await callOn()) {
        lastCall = Date.now()
      } else if (Date.now() - lastCall > endAfterMs) {
        await stopActive()
        conv = null
        key = null
      }
    } catch {
      // The call server did not answer: try again at the next beat.
    }
  }, askMs)
  watch.unref?.()

  return {
    server,
    way: 'api',
    describe,
    stats: () => stats.map((s) => ({ ...s })),
    // The runner hands tokens to the Claude-on-this-computer connector only; this one never holds one.
    setToken: () => {},
    end: async () => {
      clearInterval(watch)
      await stopActive()
      conv = null
      key = null
      await new Promise((resolve) => server.close(resolve))
    }
  }
}
