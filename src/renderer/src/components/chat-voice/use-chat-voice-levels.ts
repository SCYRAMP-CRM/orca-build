// Loudness changes many times a second, so it is written straight to the page, not through React.
import { useEffect, useRef } from 'react'
import { chatVoiceLevels } from './chat-voice-store'

export function useChatVoiceLevels(draw: (levels: { mic: number; voice: number }) => void): void {
  const drawn = useRef(draw)
  drawn.current = draw
  useEffect(() => {
    let frame = requestAnimationFrame(function tick() {
      drawn.current(chatVoiceLevels())
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [])
}
