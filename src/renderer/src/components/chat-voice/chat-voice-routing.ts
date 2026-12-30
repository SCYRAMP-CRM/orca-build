// Where a command from the voice may go. A command names the chat it was said for; it is carried out there and
// nowhere else. A request to allow something or an answer to a question belongs to the chat that asked it, so once
// the talk has moved on it cannot be answered at all.
import type { ChatVoiceCommand } from './chat-voice-commands'
import { translate } from '@/i18n/i18n'

export type VoiceCommandRoute =
  | { kind: 'current' }
  | { kind: 'left'; chatKey: string }
  | { kind: 'refused'; error: string }

/** `current`: the chat the talk is in. `left`: chats it has left that still hold their read for a short while. */
export function routeVoiceCommand(
  command: Pick<ChatVoiceCommand, 'op'> & { chatKey?: string },
  current: string,
  left: ReadonlySet<string>
): VoiceCommandRoute {
  // A service that does not name the chat (the first version) is for the chat the page has open.
  if (!command.chatKey || command.chatKey === current) {
    return { kind: 'current' }
  }
  if (command.op === 'approve' || command.op === 'answer') {
    return {
      kind: 'refused',
      error: translate(
        'auto.components.chat.voice.chat.voice.routing.e942053e7b',
        'That request belongs to another chat.'
      )
    }
  }
  if (left.has(command.chatKey)) {
    return { kind: 'left', chatKey: command.chatKey }
  }
  return {
    kind: 'refused',
    error: translate(
      'auto.components.chat.voice.chat.voice.routing.9a674b2899',
      'That chat is not open in this talk.'
    )
  }
}
