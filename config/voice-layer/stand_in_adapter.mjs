// A stand-in for the reply model, for tests only (runner.mjs --stand-in-reply). It speaks back what it was told, and
// "tell the chat <words>" hands <words> down as a send_to_agent line, so the whole path can be checked with no login.
import { createServer } from 'node:http'

export async function startAdapter({ port, token }) {
  let turnNumber = 0
  const textOf = (content) =>
    typeof content === 'string' ? content : (content || []).map((part) => part.text || '').join(' ')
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
      return reply(200, { object: 'list', data: [{ id: 'stand-in', object: 'model' }] })
    }
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      return reply(404, { error: { message: 'not found' } })
    }
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', async () => {
      // Tests: wait this long before the first word, to stand in for the real model's delay.
      const delay = Number(process.env.STAND_IN_DELAY_MS || 0)
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay))
      }
      let request
      try {
        request = JSON.parse(body)
      } catch {
        return reply(400, { error: { message: 'bad json' } })
      }
      const messages = request.messages || []
      const system = messages
        .filter((m) => m.role === 'system')
        .map((m) => textOf(m.content))
        .join('\n')
      const marker = /@act-[0-9a-f]{32}/.exec(system)?.[0]
      const last = [...messages].reverse().find((m) => m.role === 'user')
      const said = textOf(last?.content ?? '').trim()
      const told = /^tell (?:the|this) chat[ ,:]+(.+)$/i.exec(said)
      let text
      if (request.metadata?.kind === 'event') {
        text = 'That task has finished. The details are on screen.'
      } else if (told && marker) {
        text = `Checking that, I will get back to you.\n${marker} ${JSON.stringify({ name: 'send_to_agent', input: { text: told[1], delivery: 'queue' } })}`
      } else if (process.env.STAND_IN_REALISTIC) {
        // Replies shaped like the real model's: a short opening clause, then the rest.
        const replies = [
          'Sure, the chat is working on the second task and nothing has failed so far. Anything else?',
          'Checking that now, I will tell you as soon as it is done. Want anything else meanwhile?',
          'Right, the last reply says the tests passed and one file changed. Shall I read it out?',
          'The answer is four, and I can show the working on screen if you like.'
        ]
        text = replies[turnNumber++ % replies.length]
      } else {
        text = `You said: ${said || 'nothing'}.`
      }
      const id = `chatcmpl-${Date.now()}`
      const chunk = (delta, finish = null) =>
        res.write(
          `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: 'stand-in', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
        )
      if (!request.stream) {
        return reply(200, {
          id,
          object: 'chat.completion',
          created: Math.floor(Date.now() / 1000),
          model: 'stand-in',
          choices: [
            { index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }
          ],
          usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
        })
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
      chunk({ role: 'assistant', content: '' })
      for (const piece of text.match(/.{1,12}/gs) ?? []) {
        chunk({ content: piece })
        if (process.env.STAND_IN_REALISTIC) {
          await new Promise((resolve) => setTimeout(resolve, 25))
        }
      }
      chunk({}, 'stop')
      res.end('data: [DONE]\n\n')
    })
  })
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  // The runner hands a Claude token to every adapter; this one only notes that it holds one (tests), never what it is.
  return { server, setToken: () => {} }
}
