// Loudness changes many times a second, so it is written straight to the page, not through React.
import { useEffect, useEffectEvent } from 'react'
import { chatVoiceLevels } from './chat-voice-store'

export function useChatVoiceLevels(draw: (levels: { mic: number; voice: number }) => void): void {
  const drawFrame = useEffectEvent(draw)
  useEffect(() => {
    let frame = requestAnimationFrame(function tick() {
      drawFrame(chatVoiceLevels())
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [])
}
