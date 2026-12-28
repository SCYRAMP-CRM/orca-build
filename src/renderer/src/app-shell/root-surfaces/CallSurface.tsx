// Only one call feature is mounted, so the old Call's wake words and keys never run beside voice.
import { Suspense } from 'react'
import { useChatVoiceServed } from '../../components/chat-voice/chat-voice-service'
import { OverlayBoundary } from './app-root-surface-boundaries'
import { ChatVoiceHost, VoiceModeHost } from './app-root-lazy-surfaces'

export function CallSurface(): React.JSX.Element | null {
  const served = useChatVoiceServed()
  if (served === null) {
    return null
  }
  return (
    <Suspense fallback={null}>
      <OverlayBoundary boundaryId={served ? 'overlay.chat-voice' : 'overlay.voice-mode'}>
        {served ? <ChatVoiceHost /> : <VoiceModeHost />}
      </OverlayBoundary>
    </Suspense>
  )
}
