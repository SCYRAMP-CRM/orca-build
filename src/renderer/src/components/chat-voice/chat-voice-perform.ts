// Carries a command of the voice out in the chat it was said for, and tells the service how it went.
import type { ChatVoiceBridge } from './chat-voice-bridge'
import type { ChatVoiceChat, ChatVoiceCommand } from './chat-voice-commands'
import { chatVoiceKey } from './chat-voice-key'
import { leftBridge, leftKeys } from './chat-voice-left'
import { routeVoiceCommand } from './chat-voice-routing'

export type ChatVoicePerformPorts = {
  /** The bridge of the chat the talk is in, now. */
  bridge(): ChatVoiceBridge | null
  send(type: string, data: unknown): void
  /** Whether the call that asked is still the one running. */
  current(): boolean
}

export function performVoiceCommand(
  command: ChatVoiceCommand,
  here: ChatVoiceChat | null,
  done: Set<string>,
  ports: ChatVoicePerformPorts
): void {
  if (done.has(command.id)) {
    return
  }
  done.add(command.id)
  const route = routeVoiceCommand(command, here ? chatVoiceKey(here) : '', leftKeys())
  const target =
    route.kind === 'current'
      ? ports.bridge()
      : route.kind === 'left'
        ? leftBridge(route.chatKey)
        : null
  if (!target) {
    ports.send('result', {
      id: command.id,
      ok: false,
      error: route.kind === 'refused' ? route.error : 'The chat is not ready.'
    })
    return
  }
  void target.perform(command).then((result) => {
    if (ports.current()) {
      ports.send('result', result)
      ports.bridge()?.report()
    }
  })
}
