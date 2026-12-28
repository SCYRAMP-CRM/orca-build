// The one place the call shows itself, at the root of the app so it stays while you move around.
import { ChatVoiceFloatingOrb } from './ChatVoiceFloatingOrb'
import { ChatVoicePanel } from './ChatVoicePanel'
import { useChatVoiceStore } from './chat-voice-store'

export function ChatVoiceHost(): React.JSX.Element | null {
  const chat = useChatVoiceStore((s) => s.chat)
  const panelOpen = useChatVoiceStore((s) => s.panelOpen)
  if (!chat) {
    return null
  }
  return panelOpen ? <ChatVoicePanel chat={chat} /> : <ChatVoiceFloatingOrb />
}
