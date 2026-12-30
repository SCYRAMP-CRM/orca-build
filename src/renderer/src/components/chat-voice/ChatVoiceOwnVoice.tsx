// The recording for "Only your words": a short reading, from which the voice service keeps a voice print and 3 seconds of sound on its
// own computer. It opens from the switch when there is no sample yet, and stands in the settings to record again or delete.
// It only filters what is heard: it is not proof of who is speaking and never approves a permission request.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { holdMicrophone, sampleMicrophone } from './chat-voice-button-mode'
import {
  closeOnlyYouRecording,
  openOnlyYouRecording,
  ownVoiceDelete,
  ownVoiceEnrol,
  ownVoiceStatus,
  type OwnVoiceStatus
} from './chat-voice-own-voice'
import { useChatVoiceStore } from './chat-voice-store'

const SAMPLE_RATE = 16_000
const MAX_SECONDS = 24
const READING =
  'The old lighthouse stood at the edge of the harbour, and every evening the keeper climbed the long stair to light the lamp. ' +
  'Boats came home slowly through the grey water. Tomorrow I will check the calendar, send the report to the team, ' +
  'and ask whether the new build is ready. Seven blue umbrellas, twelve green tickets, and a quiet walk before supper.'

type Phase = 'idle' | 'recording' | 'sending'

async function openSampleMicrophone() {
  const opened = await sampleMicrophone()
  if (!opened) {
    throw new Error('no call')
  }
  return opened
}

/** The recording page. It closes by itself once the sample is kept, and the switch goes on. */
export function ChatVoiceOwnVoice(): React.JSX.Element | null {
  const t = useTranslate()
  const { status } = useStatus()
  const [phase, setPhase] = useState<Phase>('idle')
  const [seconds, setSeconds] = useState(0)
  const [message, setMessage] = useState('')
  const recording = useRef<{
    context: AudioContext
    stream: MediaStream
    key: string
    chunks: Float32Array[]
    timeout: number
    stopClock: () => void
  } | null>(null)

  useEffect(
    () => () => {
      const open = recording.current
      if (open) {
        window.clearTimeout(open.timeout)
        open.stopClock()
        open.stream.getTracks().forEach((track) => track.stop())
        void open.context.close()
        recording.current = null
        holdMicrophone(false)
      }
    },
    []
  )

  const finish = useCallback(async () => {
    const open = recording.current
    if (!open) {
      return
    }
    recording.current = null
    window.clearTimeout(open.timeout)
    open.stopClock()
    open.stream.getTracks().forEach((track) => track.stop())
    void open.context.close()
    holdMicrophone(false)
    setPhase('sending')
    const length = open.chunks.reduce((sum, chunk) => sum + chunk.length, 0)
    const pcm = new Int16Array(length)
    let at = 0
    for (const chunk of open.chunks) {
      for (let i = 0; i < chunk.length; i += 1) {
        pcm[at + i] = Math.max(-32768, Math.min(32767, Math.round(chunk[i] * 32767)))
      }
      at += chunk.length
    }
    const result = await ownVoiceEnrol(pcm, open.key)
    setPhase('idle')
    if (result.ok) {
      useChatVoiceStore.getState().setOnlyYou(true)
      closeOnlyYouRecording()
    } else {
      const reasons: Record<string, string> = {
        too_short: t(
          'components.chatVoice.ownVoice.tooShort',
          'The recording was too short. Read the whole text.'
        ),
        not_enough_speech: t(
          'components.chatVoice.ownVoice.notEnough',
          'Not enough speech was heard. Read the whole text and speak up a little.'
        ),
        too_quiet: t(
          'components.chatVoice.ownVoice.tooQuiet',
          'Nothing was heard. Check the microphone.'
        ),
        not_one_voice: t(
          'components.chatVoice.ownVoice.notOne',
          'That sounded like more than one voice, or too much noise. Record again somewhere quieter.'
        )
      }
      setMessage(
        reasons[result.reason ?? ''] ??
          t(
            'components.chatVoice.ownVoice.failed',
            'The voice service could not use the recording. Nothing was saved.'
          )
      )
    }
  }, [t])

  const record = useCallback(async () => {
    setMessage('')
    // The call neither hears the reading nor talks into it.
    holdMicrophone(true)
    useChatVoiceStore.getState().stopTalking()
    try {
      const { stream, key } = await openSampleMicrophone()
      const context = new AudioContext({ sampleRate: SAMPLE_RATE })
      const source = context.createMediaStreamSource(stream)
      // A script node is the plain way to read raw sound here; it only runs while recording.
      const node = context.createScriptProcessor(4096, 1, 1)
      const chunks: Float32Array[] = []
      node.onaudioprocess = (event) => {
        chunks.push(new Float32Array(event.inputBuffer.getChannelData(0)))
      }
      source.connect(node)
      node.connect(context.destination)
      const started = Date.now()
      // The recording deadline still runs when the display clock is paused.
      const timeout = window.setTimeout(() => void finish(), MAX_SECONDS * 1000)
      const stopClock = installWindowVisibilityInterval({
        run: () => setSeconds(Math.floor((Date.now() - started) / 1000)),
        intervalMs: 250
      })
      recording.current = { context, stream, key, chunks, timeout, stopClock }
      setSeconds(0)
      setPhase('recording')
    } catch {
      holdMicrophone(false)
      setMessage(
        t('components.chatVoice.ownVoice.noMic', 'The microphone could not be opened here.')
      )
    }
  }, [finish, t])

  if (status === null || status === 'missing' || !status.available) {
    return null
  }
  return (
    <div data-chat-voice-own-voice="" className="flex flex-col gap-2 px-3 py-3">
      <p className="text-sm font-medium">
        {t('components.chatVoice.onlyYou.title', 'Only your words')}
      </p>
      <p className="text-sm">
        {t(
          'components.chatVoice.ownVoice.how',
          'Read this aloud at your normal pace, about 15 seconds, into the microphone you use now. Each microphone has its own recording. Then tap Stop and save.'
        )}
      </p>
      <p className="rounded-md border border-border bg-muted px-2 py-1.5 text-sm break-words">
        {READING}
      </p>
      <p className="text-xs text-muted-foreground">
        {t(
          'components.chatVoice.ownVoice.keeps',
          'Kept on the computer that runs the voice, and nowhere else: a voice print and 3 seconds of this recording. Delete in the settings removes it, for every microphone.'
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {phase === 'recording' ? (
          <Button type="button" onClick={() => void finish()}>
            {t('components.chatVoice.ownVoice.stop', 'Stop and save')} · {seconds} s
          </Button>
        ) : (
          <Button type="button" disabled={phase === 'sending'} onClick={() => void record()}>
            {t('components.chatVoice.ownVoice.record', 'Record')}
          </Button>
        )}
        {phase === 'idle' ? (
          <Button type="button" variant="ghost" onClick={closeOnlyYouRecording}>
            {t('components.chatVoice.ownVoice.notNow', 'Not now')}
          </Button>
        ) : null}
      </div>
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}
    </div>
  )
}

function useStatus(): { status: OwnVoiceStatus | null | 'missing'; refresh: () => void } {
  const [status, setStatus] = useState<OwnVoiceStatus | null | 'missing'>(null)
  const refresh = useCallback(() => {
    void ownVoiceStatus().then((found) => setStatus(found ?? 'missing'))
  }, [])
  useEffect(refresh, [refresh])
  return { status, refresh }
}

/** In the settings, only when there is a sample: record it again for the microphone of this call, or delete them all. */
export function ChatVoiceOwnVoiceSample(): React.JSX.Element | null {
  const t = useTranslate()
  const { status, refresh } = useStatus()
  const live = useChatVoiceStore((s) => s.phase === 'live')
  const [message, setMessage] = useState('')
  const remove = async (): Promise<void> => {
    const done = await ownVoiceDelete()
    setMessage(
      done
        ? t(
            'components.chatVoice.ownVoice.deleted',
            'Your voice recordings are deleted, for every microphone.'
          )
        : t(
            'components.chatVoice.ownVoice.notDeleted',
            'Your voice recordings could not be deleted.'
          )
    )
    if (done) {
      useChatVoiceStore.getState().setOnlyYou(false)
    }
    refresh()
  }
  const enrolled = status !== null && status !== 'missing' && status.available && status.enrolled
  if (!enrolled && !message) {
    return null
  }
  return (
    <div data-chat-voice-own-voice-sample="" className="flex flex-col gap-2">
      <span className="text-sm">{t('components.chatVoice.onlyYou.title', 'Only your words')}</span>
      {enrolled ? (
        <div className="flex flex-wrap items-center gap-2">
          {live ? (
            <Button type="button" variant="secondary" size="sm" onClick={openOnlyYouRecording}>
              {t('components.chatVoice.ownVoice.again', 'Record again')}
            </Button>
          ) : null}
          <Button type="button" variant="outline" size="sm" onClick={() => void remove()}>
            {t('components.chatVoice.ownVoice.delete', 'Delete my voice recordings')}
          </Button>
        </div>
      ) : null}
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}
    </div>
  )
}
