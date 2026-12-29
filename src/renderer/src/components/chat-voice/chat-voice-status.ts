// What the call is doing right now, as one word for the orb and the panel.
import type { Translate } from '@/i18n/use-translate'
import { useChatVoiceTalkStore } from './chat-voice-button-mode'
import { useChatVoiceStore } from './chat-voice-store'

export type ChatVoiceStatus =
  | 'connecting'
  | 'listening'
  | 'hearing'
  | 'thinking'
  | 'working'
  | 'error'
  | 'speaking'
  | 'muted'
  | 'closed'
  | 'paused'
  | 'pausedMuted'
  | 'ended'

export function chatVoiceStatus(state: {
  phase: string
  muted: boolean
  paused?: boolean
  panelStatus: string | undefined
  /** Listen and Done: the microphone is closed until the owner presses Listen. */
  buttonMode?: boolean
  listening?: boolean
}): ChatVoiceStatus {
  if (state.phase === 'connecting') {
    return 'connecting'
  }
  if (state.phase !== 'live') {
    return 'ended'
  }
  // Paused shows over everything: the voice says only "Paused" and then nothing. Mute and pause are two separate
  // switches (microphone off, voice deaf), so both can be on and the label says so.
  if (state.paused) {
    return state.muted ? 'pausedMuted' : 'paused'
  }
  // The voice still speaks while you are muted, so its speech shows over the mute.
  if (state.panelStatus === 'speaking') {
    return 'speaking'
  }
  if (state.muted) {
    return 'muted'
  }
  // An error and long work never look like thinking.
  if (state.panelStatus === 'error' || state.panelStatus === 'working') {
    return state.panelStatus
  }
  if (state.buttonMode) {
    // Nothing the voice is doing: the screen says whether the microphone is open.
    if (state.panelStatus === 'thinking') {
      return 'thinking'
    }
    return state.listening ? 'hearing' : 'closed'
  }
  if (state.panelStatus === 'listening') {
    return 'hearing'
  }
  return state.panelStatus === 'thinking' ? 'thinking' : 'listening'
}

export function useChatVoiceStatus(): ChatVoiceStatus {
  const buttonMode = useChatVoiceTalkStore((s) => s.mode === 'listen-done')
  const listening = useChatVoiceTalkStore((s) => s.listening)
  return useChatVoiceStore((s) =>
    chatVoiceStatus({
      phase: s.phase,
      muted: s.muted,
      paused: s.paused,
      panelStatus: s.panel?.status,
      buttonMode,
      listening
    })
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
    case 'working':
      return t('components.chatVoice.status.working', 'Working')
    case 'error':
      return t('components.chatVoice.status.error', 'Problem')
    case 'speaking':
      return t('components.chatVoice.status.speaking', 'Speaking')
    case 'muted':
      return t('components.chatVoice.status.muted', 'Muted')
    case 'closed':
      return t('components.chatVoice.status.closed', 'Not listening')
    case 'paused':
      return t('components.chatVoice.status.paused', 'Paused')
    case 'pausedMuted':
      return t('components.chatVoice.status.pausedMuted', 'Paused · Muted')
    case 'ended':
      return t('components.chatVoice.status.ended', 'Call ended')
    default:
      return t('components.chatVoice.status.listening', 'Listening')
  }
}
