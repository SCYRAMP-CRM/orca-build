// What a talk's chat keeps besides its journal, for "What did I ask you earlier?" and "What is still open?" (item 357): the words
// the owner said in this chat's calls (chatVoiceLines) and the chat's open items. Read only when asked, only for the chat the talk
// is in, over the server's own socket. A part that cannot be read is left out and named, never guessed.
const SAID_MOST = 300
const WAIT_MS = 1500

const within = (promise) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('slow')), WAIT_MS)
    promise.then(resolve, reject).finally(() => clearTimeout(timer))
  })

export function createChatHistory({ call, sessionOf, redact = (text) => text }) {
  /** The owner's words in this chat's calls since `since` (ms), oldest first; null when they cannot be read (an older server). */
  async function said(key, since = 0) {
    try {
      const read = await within(call('chatVoiceLines.read', { sessionId: sessionOf(key) }))
      return (read?.lines ?? [])
        .filter((line) => line.who === 'you' && !line.gone && line.at * 1000 >= since)
        .slice(-SAID_MOST)
        .map((line) => ({
          text: redact(String(line.text)).slice(0, 200),
          at: Math.round(line.at * 1000)
        }))
    } catch {
      return null
    }
  }

  /** The open items made in this chat: [{title, status}]; null when they cannot be read. A chat of no agent has none. */
  async function items(key, botId) {
    if (!botId) {
      return []
    }
    try {
      const read = await within(call('bots.items.list', { botId, chat: sessionOf(key), limit: 20 }))
      return (read?.items ?? []).map((item) => ({
        title: redact(String(item.title ?? '')).slice(0, 160),
        status: String(item.status ?? '')
      }))
    } catch {
      return null
    }
  }

  /** The answer of the bridge's recall for `what` "open" (the chat's items) or "asked" (the owner's own requests since `since`). */
  async function lookBack(talk, key, what, since) {
    if (what === 'open') {
      return { found: [], items: await items(key, talk.meta.get(key)?.botId) }
    }
    const asked = talk.record.asked(since)
    return { found: [], asked, said: await said(key, since), partial: Boolean(talk.more) }
  }

  return { said, items, lookBack }
}
