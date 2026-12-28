import type { Translate } from '@/i18n/use-translate'
import type { FeatureDefinition } from '@/web/routes/web-feature-definition'

export default function features(t: Translate): readonly FeatureDefinition[] {
  return [
    {
      id: 'voice-chat',
      title: t('web.features.entries.voice-chat.title', 'Voice in every chat'),
      description: t(
        'web.features.entries.voice-chat.description',
        'Talk to a Claude or Codex chat and hear the answer. Work you ask for goes to that chat with its own model, effort and access.'
      ),
      group: 'voice',
      status: 'preview',
      location: t('web.features.entries.voice-chat.location', 'Orca Dev · Chat composer'),
      keywords: [
        t('web.features.entries.voice-chat.keyword1', 'talk'),
        t('web.features.entries.voice-chat.keyword2', 'microphone'),
        t('web.features.entries.voice-chat.keyword3', 'call'),
        t('web.features.entries.voice-chat.keyword4', 'speech')
      ]
    }
  ]
}
