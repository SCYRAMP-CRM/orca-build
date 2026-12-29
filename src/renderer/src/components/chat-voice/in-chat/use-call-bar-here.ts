// Whether the call is on the chat a message box belongs to, and shown in the chat (item 358).
import { useContext } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { ChatVoiceComposerContext } from '../chat-voice-composer-chat'
import { chatVoiceKey, useChatVoiceStore } from '../chat-voice-store'
import { chatVoiceStatusLabel, useChatVoiceStatus } from '../chat-voice-status'
import { useShowCallStore } from './chat-voice-in-chat-store'

/** Whether the call is on the chat this message box belongs to, and shown in the chat. */
export function useCallBarHere(): boolean {
  const chat = useContext(ChatVoiceComposerContext)
  const inChat = useShowCallStore((s) => s.mode === 'chat')
  const key = chat ? chatVoiceKey(chat) : ''
  const here = useChatVoiceStore((s) => s.chat !== null && chatVoiceKey(s.chat) === key)
  const phase = useChatVoiceStore((s) => s.phase)
  return (
    inChat &&
    here &&
    chat?.visible === true &&
    (phase === 'connecting' || phase === 'live' || phase === 'ended')
  )
}

/** The hint of the message box while the call's bar is on it: the box stays open for typing. */
export function useCallTypeHint(): string | undefined {
  const t = useTranslate()
  const here = useCallBarHere()
  const status = useChatVoiceStatus()
  if (!here || status === 'ended') {
    return undefined
  }
  // The state of the call stands in the box itself; while it only listens, it also says the box is open for typing.
  return status === 'listening'
    ? t('components.chatVoice.inChat.speakOrType', 'Listening. Speak, or type here')
    : chatVoiceStatusLabel(status, t)
}
