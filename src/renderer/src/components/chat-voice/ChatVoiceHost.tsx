// The one place the call shows itself, at the root of the app so it stays while you move around.
import { ChatVoiceFloatingOrb } from './ChatVoiceFloatingOrb'
import { ChatVoicePanel } from './ChatVoicePanel'
import { useChatVoiceStore } from './chat-voice-store'
import { chatVoiceKey } from './chat-voice-key'
import { useCallBarsStore } from './in-chat/chat-voice-in-chat-store'

export function ChatVoiceHost(): React.JSX.Element | null {
  const chat = useChatVoiceStore((s) => s.chat)
  const panelOpen = useChatVoiceStore((s) => s.panelOpen)
  // With the call shown in the chat and that chat on screen, its bar stands in for the orb and the panel.
  const inChat = useCallBarsStore((s) => chat !== null && s.shown.has(chatVoiceKey(chat)))
  if (!chat || inChat) {
    return null
  }
  return panelOpen ? <ChatVoicePanel chat={chat} /> : <ChatVoiceFloatingOrb />
}
