// The gear: the microphone and the choices for the voice pipeline. They apply from the next call.
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import { ChatVoiceOwnVoiceSample } from './ChatVoiceOwnVoice'
import { ChatVoiceVoiceModel } from './ChatVoiceVoiceModel'
import { CHAT_VOICE_BASE } from './chat-voice-service'
import { useChatVoiceStore } from './chat-voice-store'
import { ChatVoiceShowCall } from './in-chat/ChatVoiceShowCall'

type Choice = { id: string; label: string; note?: string }
type Group = {
  id: string
  label: string
  default?: string
  choices?: Choice[]
  dependsOn?: string
  choicesBy?: Record<string, { default: string; choices: Choice[] }>
}

const SYSTEM_MICROPHONE = '__system'

/** What this voice service can do while a call runs, as it says in its options. An older service says nothing. */
type Features = { liveNoisy: boolean }

function useOptions(): { groups: Group[]; features: Features } | null | 'missing' {
  const [options, setOptions] = useState<
    { groups: Group[]; features: Features } | null | 'missing'
  >(null)
  useEffect(() => {
    let gone = false
    fetch(`${CHAT_VOICE_BASE}/api/options`, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('none'))))
      .then(
        (found: { groups: Group[]; features?: string[] }) =>
          !gone &&
          setOptions({
            groups: found.groups,
            features: { liveNoisy: found.features?.includes('live-noisy') === true }
          }),
        () => !gone && setOptions('missing')
      )
    return () => {
      gone = true
    }
  }, [])
  return options
}

/** The browser names its microphones only after it has allowed one once. */
function useMicrophones(): MediaDeviceInfo[] {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  useEffect(() => {
    let gone = false
    void navigator.mediaDevices?.enumerateDevices().then((found) => {
      if (!gone) {
        setDevices(found.filter((device) => device.kind === 'audioinput' && device.deviceId))
      }
    })
    return () => {
      gone = true
    }
  }, [])
  return devices
}

function Row({
  label,
  value,
  choices,
  onChange
}: {
  label: string
  value: string
  choices: Choice[]
  onChange: (value: string) => void
}): React.JSX.Element {
  return (
    <label className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <span className="text-sm">{label}</span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger size="sm" aria-label={label} className="w-60 max-w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" className="max-w-[min(20rem,calc(100vw-2rem))]">
          {choices.map((choice) => (
            <SelectItem key={choice.id} value={choice.id}>
              {choice.note ? `${choice.label} · ${choice.note}` : choice.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  )
}

export function ChatVoiceSettings(): React.JSX.Element {
  const t = useTranslate()
  const options = useOptions()
  const groups = options === null || options === 'missing' ? options : options.groups
  const devices = useMicrophones()
  const settings = useChatVoiceStore((s) => s.settings)
  const microphoneId = useChatVoiceStore((s) => s.microphoneId)
  const microphone = useChatVoiceStore((s) => s.microphone)
  const echoCancellation = useChatVoiceStore((s) => s.echoCancellation)
  const chat = useChatVoiceStore((s) => s.chat)
  const changed = useChatVoiceStore(
    (s) =>
      s.microphoneId !== s.callMicrophoneId ||
      JSON.stringify(s.settings) !== JSON.stringify(s.callSettings)
  )
  const system = {
    id: SYSTEM_MICROPHONE,
    label: t('components.chatVoice.settings.systemMicrophone', 'System default')
  }
  const microphones = [
    system,
    ...devices.map((device, index) => ({
      id: device.deviceId,
      label:
        device.label ||
        t('components.chatVoice.settings.microphoneNumber', 'Microphone {{number}}', {
          number: index + 1
        })
    }))
  ]
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto scrollbar-sleek px-3 py-3">
      <Row
        label={t('components.chatVoice.settings.microphone', 'Microphone')}
        value={
          microphones.some((entry) => entry.id === microphoneId) ? microphoneId : SYSTEM_MICROPHONE
        }
        choices={microphones}
        onChange={(value) =>
          useChatVoiceStore.getState().setMicrophone(value === SYSTEM_MICROPHONE ? '' : value)
        }
      />
      {groups === null ? (
        <p className="text-sm text-muted-foreground">
          {t('components.chatVoice.settings.loading', 'Loading…')}
        </p>
      ) : groups === 'missing' ? (
        <p className="text-sm text-muted-foreground">
          {t('components.chatVoice.settings.missing', 'The voice service did not answer.')}
        </p>
      ) : (
        groups
          .filter((group) => group.id !== 'ownVoice') // the switch on the call screen
          .map((group) => {
            // A group such as the voice lists different choices for each text-to-speech model.
            const parent = group.dependsOn
            const by = parent
              ? group.choicesBy?.[
                  settings[parent] ?? groups.find((other) => other.id === parent)?.default ?? ''
                ]
              : undefined
            const choices = by?.choices ?? group.choices ?? []
            const fallback = by?.default ?? group.default ?? ''
            return (
              <Row
                key={group.id}
                label={group.label}
                value={settings[group.id] ?? fallback}
                choices={choices}
                onChange={(value) =>
                  useChatVoiceStore
                    .getState()
                    .setSetting(group.id, value === fallback ? null : value)
                }
              />
            )
          })
      )}
      <ChatVoiceVoiceModel />
      <ChatVoiceShowCall />
      <ChatVoiceOwnVoiceSample />
      <p className="text-xs text-muted-foreground">
        {t('components.chatVoice.settings.nextCall', 'Changes apply from the next call.')}
        {microphone ? ` ${microphone}.` : ''}
        {echoCancellation === null
          ? ''
          : echoCancellation
            ? ` ${t('components.chatVoice.settings.echoOn', 'Echo cancel is on.')}`
            : ` ${t('components.chatVoice.settings.echoOff', 'Echo cancel is off in this browser, so approvals need a tap.')}`}
      </p>
      {changed && chat ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => void useChatVoiceStore.getState().start(chat)}
        >
          {t('components.chatVoice.settings.reconnect', 'Reconnect to apply')}
        </Button>
      ) : null}
    </div>
  )
}
