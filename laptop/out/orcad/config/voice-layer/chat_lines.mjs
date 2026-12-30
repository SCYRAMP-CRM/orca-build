// The lines of a call, handed to the Orca server to keep with the chat (item 357 F): chatVoiceLines.append on this computer, only for a
// server that advertises chat-voice-lines.v1 (an older one gets nothing, and the page keeps its own copy). Text only; never logged.
export const CHAT_VOICE_LINES_CAPABILITY = 'chat-voice-lines.v1'
const AT_ONCE = 200

export function createLinesWriter({ call, sessionOf }) {
  const capable = (t) =>
    (t.keepsLines ??= call('status.get').then(
      (status) =>
        Array.isArray(status?.capabilities) &&
        status.capabilities.includes(CHAT_VOICE_LINES_CAPABILITY),
      () => false
    ))

  /** Adds lines for chat `key`. Answers whether the server kept them; a refusal or an older server is not an error for the call. */
  return async function appendLines(t, key, lines) {
    const sessionId = sessionOf(key)
    if (!sessionId || !Array.isArray(lines) || lines.length === 0 || !(await capable(t))) {
      return { kept: 0 }
    }
    try {
      let kept = 0
      for (let at = 0; at < lines.length; at += AT_ONCE) {
        kept = (
          await call('chatVoiceLines.append', { sessionId, lines: lines.slice(at, at + AT_ONCE) })
        ).kept
      }
      return { kept }
    } catch {
      return { kept: 0 }
    }
  }
}
