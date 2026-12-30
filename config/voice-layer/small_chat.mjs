// The overlay only reads and writes the enabled, owner-only Assistant. A missing or ambiguous
// session never implies permission to use an ordinary chat.
// POST { id, text, key } uses the key returned by the last GET as a precondition.
import { chatKeyOf } from './chat_bridge.mjs'

export const SMALL_CHAT_PATH = '/orca-voice/small-chat'
export const MAX_TEXT = 8000
export const MESSAGES = 20
export const MESSAGE_LETTERS = 2000
const KEEP_IDS = 200
const ID_FORM = /^\d{13}-[0-9a-f]{32}$/
const MAX_BODY = 100_000

const textOf = (item) =>
  item.body.blocks
    .map((block) => (block.type === 'text' ? block.text : ''))
    .filter(Boolean)
    .join('\n')
    .trim()

/** `call(method, params)` reaches the server; `app` is the app's own reading and writing code (chat_pc.generated.mjs). */
export function createSmallChat({ call, app }) {
  const sent = new Map()

  async function chosen() {
    const settings = await call('bots.assistant.settings')
    const bots = settings?.enabled === true ? (await call('bots.list')).bots : []
    const candidates = (bots ?? [])
      .filter((bot) => !bot.paused && bot.assistantChat?.sessionId !== bot.chatSessionId)
      .map((bot) => app.assistantVoiceChat({ ...bot, hostId: bot.hostId ?? 'local' }, chatKeyOf))
      .filter(Boolean)
    const [entry] = candidates
    if (
      candidates.length !== 1 ||
      !entry.sessionId ||
      entry.key.length > 200 ||
      /[\s\p{Cc}]/u.test(entry.key)
    ) {
      throw Object.assign(
        new Error('Assistant is unavailable. Check Assistant settings in Orca.'),
        { status: 503, expose: true }
      )
    }
    return { entry, sessionId: entry.sessionId, chats: candidates }
  }

  async function readChat(target) {
    const result = await call('agentSession.history', {
      sessionId: target.sessionId,
      direction: 'tail',
      limit: 75
    })
    return app.readVoiceChat(
      result,
      { title: target.entry.label, agent: 'claude' },
      { key: target.entry.key, chats: target.chats }
    )
  }

  async function messages() {
    const target = await chosen()
    const read = await readChat(target)
    const items = (read.state?.items ?? []).filter(
      (item) =>
        item.body?.kind === 'message' &&
        (item.body.role === 'user' || item.body.role === 'assistant') &&
        (item.agentId ?? null) === null &&
        textOf(item) !== ''
    )
    const requests =
      (read.snapshot?.approvals?.length ?? 0) + (read.snapshot?.questions?.length ?? 0) > 0
    return {
      chat: {
        kind: target.entry.kind,
        key: target.entry.key,
        label: String(target.entry.label ?? '').slice(0, 120),
        state: target.entry.state ?? 'idle',
        needsYou: target.entry.state === 'needs you' || requests
      },
      messages: items.slice(-MESSAGES).map((item) => ({
        id: String(item.itemId),
        who: item.body.role === 'assistant' ? 'assistant' : 'owner',
        text: textOf(item).slice(0, MESSAGE_LETTERS),
        at: Number(item.observedAt) || 0
      }))
    }
  }

  async function write(id, text, key) {
    const target = await chosen()
    if (key !== target.entry.key) {
      return { status: 409, body: { ok: false, error: 'Reopen Assistant before sending.' } }
    }
    const read = await readChat(target)
    if (read.fence === null || read.fence === undefined) {
      return { status: 409, body: { ok: false, error: 'The chat is not ready.' } }
    }
    const request = app.sendWrite({
      sessionId: target.sessionId,
      operationId: id,
      fence: read.fence,
      text,
      // Something sent while the chat waits for the owner's yes is queued, never lost.
      queue: app.chatHoldsRequest(read)
    })
    // The same request with the same operation id may go out again after an uncertain failure: the chat records it once.
    for (let tries = 0; tries < 2; tries += 1) {
      try {
        const outcome = await call(request.method, request.params)
        if (outcome?.ok === false) {
          return { status: 502, body: { ok: false, error: 'The chat did not accept it.' } }
        }
        return { status: 200, body: { ok: true, id } }
      } catch (error) {
        if (error.code) {
          return { status: 502, body: { ok: false, error: 'The chat did not accept it.' } }
        }
      }
    }
    return { status: 502, body: { ok: false, error: 'That did not go through.' } }
  }

  /** One typed message, once. The same id again gets the first answer. */
  function send(body) {
    const id = body?.id
    const text = body?.text
    if (typeof id !== 'string' || !ID_FORM.test(id)) {
      return Promise.resolve({ status: 400, body: { ok: false, error: 'No valid message id.' } })
    }
    if (typeof text !== 'string' || text.trim().length === 0 || text.length > MAX_TEXT) {
      return Promise.resolve({
        status: 400,
        body: { ok: false, error: `A message is 1 to ${MAX_TEXT} letters.` }
      })
    }
    const known = sent.get(id)
    if (known) {
      return known
    }
    const running = write(id, text, body.key).catch((error) => ({
      status: error.status ?? 502,
      body: { ok: false, error: error.expose ? error.message : 'That did not go through.' }
    }))
    sent.set(id, running)
    // A failure may be tried again with the same id; only a success is remembered as final.
    void running.then((answer) => {
      if (answer.status !== 200) {
        sent.delete(id)
      }
    })
    for (const old of [...sent.keys()].slice(0, -KEEP_IDS)) {
      sent.delete(old)
    }
    return running
  }

  return { messages, send }
}

/** The request's JSON, counted while it is read: a body over the limit stops being read, whatever its headers said. */
async function readJson(req) {
  let text = ''
  for await (const part of req) {
    text += part
    if (text.length > MAX_BODY) {
      req.destroy?.()
      return null
    }
  }
  try {
    return text ? JSON.parse(text) : {}
  } catch {
    return null
  }
}

/** One answer for the route: `chat` is a small chat, `answer(res, status, body)` writes the reply. */
export async function handleSmallChat(req, res, answer, chat) {
  try {
    if (req.method === 'GET') {
      return answer(res, 200, await chat.messages())
    }
    const body = await readJson(req)
    if (body === null) {
      return answer(res, 400, { ok: false, error: 'Unreadable message.' })
    }
    const result = await chat.send(body)
    return answer(res, result.status, result.body)
  } catch (error) {
    // Only this file's own fixed sentences are ever returned: never a text that came from the chat or from the owner.
    return answer(res, error.expose ? error.status : 503, {
      error: error.expose ? error.message : 'The chat is not reachable.'
    })
  }
}

let built = null

/** The route's own way: builds the small chat for this computer's server on first use (nothing is read before that). */
export async function smallChatHandler(req, res, answer, config) {
  const userData = config?.orcaUserData
  if (typeof userData !== 'string' || userData === '') {
    return answer(res, 503, { error: "This computer's chats are not reachable from here." })
  }
  if (built?.userData !== userData) {
    const [{ createOrcaCaller }, app] = await Promise.all([
      import('./chat_bridge.mjs'),
      import('./chat_pc.generated.mjs')
    ])
    built = { userData, chat: createSmallChat({ call: createOrcaCaller({ userData }), app }) }
  }
  return handleSmallChat(req, res, answer, built.chat)
}
