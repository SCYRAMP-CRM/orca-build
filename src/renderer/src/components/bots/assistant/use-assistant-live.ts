import { useCallback, useEffect, useRef, useState } from 'react'
import { callBotRpc } from '@/lib/bot-hosts'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type { AssistantLive } from '../../../../../shared/bots/bot-assistant-live'
import type { Bot } from '../../../../../shared/bot-types'

/** A slow safety read; the real refreshes are a turn ending, a press, and the window coming back. */
const SAFETY_READ_MS = 45_000
const SETTLE_MS = 400
const CHANGE_READ_MS = 1500

/**
 * The Assistant's live list, read from the host's records. It reads when the list opens, a turn ends
 * (`refreshKey` changes), the host says work changed, the window is shown again, after the owner's own press,
 * and every 45 s while
 * the window is visible: never faster, and never by asking a model.
 */
export function useAssistantLive(bot: Bot, refreshKey: string) {
  const [live, setLive] = useState<AssistantLive | null>(null)
  const [failed, setFailed] = useState(false)
  const reading = useRef(false)
  const again = useRef(false)
  const read = useCallback(async () => {
    if (reading.current) {
      again.current = true
      return
    }
    reading.current = true
    do {
      again.current = false
      try {
        setLive(await callBotRpc<AssistantLive>(bot, 'bots.assistant.live', { botId: bot.id }))
        setFailed(false)
      } catch {
        setFailed(true)
      }
    } while (again.current)
    reading.current = false
  }, [bot])
  useEffect(() => {
    const timer = setTimeout(() => void read(), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [read, refreshKey])
  // The host's own notice that work changed (a worker started, ended, asked): read again soon, but
  // never more than once in a while.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const stop = onBotsChanged(() => {
      if (timer === null) {
        timer = setTimeout(() => {
          timer = null
          void read()
        }, CHANGE_READ_MS)
      }
    }, bot.hostId)
    return () => {
      stop()
      if (timer !== null) {
        clearTimeout(timer)
      }
    }
  }, [read, bot.hostId])
  useEffect(
    () =>
      installWindowVisibilityInterval({
        run: () => void read(),
        intervalMs: SAFETY_READ_MS,
        slowWhileUnfocused: true
      }),
    [read]
  )
  return { live, failed, reload: read }
}
