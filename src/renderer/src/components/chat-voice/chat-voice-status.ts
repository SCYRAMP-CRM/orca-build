// What the call is doing right now, as one word for the orb and the panel.
import type { Translate } from '@/i18n/use-translate'
import { useChatVoiceStore } from './chat-voice-store'

export type ChatVoiceStatus =
  | 'connecting'
  | 'listening'
  | 'hearing'
  | 'thinking'
  | 'speaking'
  | 'muted'
  | 'ended'

export function chatVoiceStatus(state: {
  phase: string
  muted: boolean
  panelStatus: string | undefined
}): ChatVoiceStatus {
  if (state.phase === 'connecting') {
    return 'connecting'
  }
  if (state.phase !== 'live') {
    return 'ended'
  }
  // The voice still speaks while you are muted, so its speech shows over the mute.
  if (state.panelStatus === 'speaking') {
    return 'speaking'
  }
  if (state.muted) {
    return 'muted'
  }
  if (state.panelStatus === 'listening') {
    return 'hearing'
  }
  return state.panelStatus === 'thinking' ? 'thinking' : 'listening'
}

export function useChatVoiceStatus(): ChatVoiceStatus {
  return useChatVoiceStore((s) =>
    chatVoiceStatus({ phase: s.phase, muted: s.muted, panelStatus: s.panel?.status })
  )
}

export function chatVoiceStatusLabel(status: ChatVoiceStatus, t: Translate): string {
  switch (status) {
    case 'connecting':
      return t('components.chatVoice.status.connecting', 'Connecting…')
    case 'hearing':
      return t('components.chatVoice.status.hearing', 'Hearing you')
    case 'thinking':
      return t('components.chatVoice.status.thinking', 'Thinking')
    case 'speaking':
      return t('components.chatVoice.status.speaking', 'Speaking')
    case 'muted':
      return t('components.chatVoice.status.muted', 'Muted')
    case 'ended':
      return t('components.chatVoice.status.ended', 'Call ended')
    default:
      return t('components.chatVoice.status.listening', 'Listening')
  }
}
