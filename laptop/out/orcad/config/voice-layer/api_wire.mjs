// The words of an answer as OpenAI-style server-sent chunks (what live.py and haiku.py read), with the headers held back until the first
// word, so that a failure before any word can still be answered with a plain 409 and its sentence (item 357).
export function writer(res, stream, modelNow) {
  const id = `chatcmpl-${Date.now()}`
  let open = false
  const chunk = (delta, finish = null) =>
    res.write(
      `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: modelNow(), choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
    )
  return {
    get open() {
      return open
    },
    begin() {
      if (open) {
        return
      }
      open = true
      if (stream) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-store',
          'x-voice-way': 'api'
        })
        chunk({ role: 'assistant', content: '' })
      }
    },
    word(piece) {
      this.begin()
      if (stream) {
        chunk({ content: piece })
      }
    },
    end() {
      this.begin()
      if (stream) {
        chunk({}, 'stop')
        res.end('data: [DONE]\n\n')
      }
    },
    /** Words already went out: the reason is said after them, as it is. */
    endWith(words) {
      this.begin()
      if (stream) {
        chunk({ content: ` ${words}` })
        chunk({}, 'stop')
        res.end('data: [DONE]\n\n')
      }
    }
  }
}
