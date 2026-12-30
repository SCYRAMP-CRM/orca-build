import { useSyncExternalStore } from 'react'
import { Phone, PhoneOff } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { leadFleetBot, realVoiceFleet } from '@/components/voice-mode/session/voice-fleet-port'
import { pressVoiceModeButton } from '@/components/voice-mode/ui/voice-mode-start'
import {
  useVoiceModeSources,
  useVoiceSessionLive
} from '@/components/voice-mode/ui/voice-mode-sources'
import { useTranslate } from '@/i18n/use-translate'
import { subscribeToBotCatalog, useBots } from '@/lib/bot-catalog'
import { readLiveBotHostIds } from '@/lib/bot-catalog-snapshot'
import { useAppStore } from '@/store'
import { sameFleetBot } from '../../../../shared/bots/bot-fleet-routing'
import { useChatVoiceServed } from '../chat-voice/chat-voice-service'
import { useChatVoiceStore } from '../chat-voice/chat-voice-store'
import { VoiceCallHistoryButton } from './VoiceCallHistoryButton'

export function FleetCallButton(): React.JSX.Element {
  const t = useTranslate()
  const served = useChatVoiceServed()
  const sources = useVoiceModeSources()
  const oldLive = useVoiceSessionLive()
  const connected = useChatVoiceStore((s) => s.phase === 'connecting' || s.phase === 'live')
  const live = served ? connected : oldLive
  const lead = leadFleetBot(useBots())
  const hosts = useSyncExternalStore(subscribeToBotCatalog, readLiveBotHostIds, readLiveBotHostIds)
  const dictating = useAppStore(
    (state) => state.dictationState !== 'idle' && state.dictationState !== 'error'
  )
  const available = lead?.chatSessionId && !lead.paused && hosts.includes(lead.hostId)
  const unavailable = t('bots.fleet.unavailable', 'Lead Bot unavailable')
  const label = live
    ? t('components.native-chat.composer.endVoiceMode', 'End call')
    : dictating
      ? t('bots.fleet.finishDictation', 'Finish dictation to call')
      : available
        ? t('bots.fleet.callLead', 'Call {{name}}', { name: lead.name })
        : unavailable
  return (
    <div className="mx-1 mb-1 flex shrink-0 items-center gap-1">
      {served !== null && !sources.offSwitchSet() ? (
        <Button
          type="button"
          size="toolbar"
          variant={live ? 'secondary' : 'outline'}
          className="min-w-0 flex-1 pointer-coarse:h-11"
          disabled={!live && (dictating || !available)}
          onClick={(event) => {
            if (event.detail > 1) {
              return
            }
            if (live) {
              if (served) {
                useChatVoiceStore.getState().end()
              } else {
                sources.controller.stop()
              }
              return
            }
            const current = realVoiceFleet.lead()
            const chat =
              current && sameFleetBot(current, lead) && realVoiceFleet.currentChat(current)
            if (!chat || chat.sessionId !== lead?.chatSessionId) {
              toast.error(unavailable)
              return
            }
            if (served) {
              void useChatVoiceStore.getState().start({ ...chat, title: lead.name })
            } else {
              pressVoiceModeButton(sources, chat, event.currentTarget)
            }
          }}
        >
          {live ? <PhoneOff className="size-4" /> : <Phone className="size-4" />}
          <span className="truncate">{label}</span>
        </Button>
      ) : null}
      <VoiceCallHistoryButton />
    </div>
  )
}
