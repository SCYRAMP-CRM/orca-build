// The one name a chat has in a talk: the computer it runs on, and its session. The voice service uses the same string.
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'

export function chatVoiceKey(chat: { sessionId: string; target: RuntimeClientTarget }): string {
  const host = chat.target.kind === 'environment' ? chat.target.environmentId : 'local'
  return `${host}:${chat.sessionId}`
}
