// The lines of a voice call, kept with the chat on this computer (item 357 F): the voice service adds them through its bridge, the
// page reads them, so the phone, the PC and a reload show the same list. Text only; deleted with the chat. A client checks for
// chat-voice-lines.v1 first and keeps its browser copy against a host without it.
import { OptionsParams } from '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-core-params'
import { VoiceLinesAppendParams } from '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-params'
import {
  appendChatVoiceLines,
  clearChatVoiceLines,
  readChatVoiceLines,
  readChatVoiceLinesClearedAt,
  type ChatVoiceLine
} from '../../../../../native-chat/chat-voice-lines/chat-voice-lines-store'
import { getProfileUserDataPath } from '../../../../../orca-profiles/profile-storage-paths'
import { defineMethod, notShared } from '../../../core'
import { requireInstalledStructuredHost } from '../creation/structured-agent-session-gate'

export const CHAT_VOICE_LINES_METHODS = [
  defineMethod({
    name: 'chatVoiceLines.read',
    // What the owner said in a call is theirs: a teammate of a shared chat never reads it.
    ...notShared('workspace'),
    params: OptionsParams,
    handler: async ({ sessionId }, ctx): Promise<{ lines: ChatVoiceLine[]; clearedAt: number }> => {
      await requireInstalledStructuredHost(ctx, sessionId, true)
      const folder = getProfileUserDataPath()
      return {
        lines: await readChatVoiceLines(folder, sessionId),
        // Up to when the owner deleted them: a device that still holds older lines of its own drops them.
        clearedAt: await readChatVoiceLinesClearedAt(folder, sessionId)
      }
    }
  }),
  defineMethod({
    name: 'chatVoiceLines.delete',
    // Only the owner's own devices delete: what was said in a call is theirs (a teammate of a shared chat is refused, as for reading).
    ...notShared('workspace'),
    params: OptionsParams,
    handler: async (
      { sessionId },
      ctx
    ): Promise<{ removed: number; clearedAt: number }> => {
      await requireInstalledStructuredHost(ctx, sessionId)
      return clearChatVoiceLines(getProfileUserDataPath(), sessionId, Date.now() / 1000)
    }
  }),
  defineMethod({
    name: 'chatVoiceLines.append',
    // What the owner said in a call is theirs: a teammate of a shared chat never reads it.
    ...notShared('workspace'),
    params: VoiceLinesAppendParams,
    handler: async ({ sessionId, lines }, ctx): Promise<{ kept: number }> => {
      await requireInstalledStructuredHost(ctx, sessionId)
      return { kept: await appendChatVoiceLines(getProfileUserDataPath(), sessionId, lines) }
    }
  })
]
