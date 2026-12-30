import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store'
import type { SettingsHostScope } from '../host-scope/settings-host-scope'
import { useBots } from '@/lib/bot-catalog'
import { openBotAssistant } from '@/components/bots/assistant/assistant-open'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { useAssistantSettings } from '@/components/bots/assistant/assistant-settings'
import { ASSISTANT_MAX_WORKERS_LIMIT } from '../../../../../shared/bots/bot-assistant'
import { SettingsRow, SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { SettingsGroup } from '../section-layout/SettingsGroup'

/** The Assistant chat's switch (off until turned on here) and how many workers it runs at once. */
export function AssistantChatSetting({
  hostScope
}: {
  hostScope: SettingsHostScope
}): React.JSX.Element | null {
  const t = useTranslate()
  const { settings, save } = useAssistantSettings(hostScope.target)
  const closeSettingsPage = useAppStore((s) => s.closeSettingsPage)
  const [draft, setDraft] = useState<string | null>(null)
  const bots = useBots(settings?.enabled === true)
  const [opening, setOpening] = useState(false)
  const [failed, setFailed] = useState(false)
  const open = async (): Promise<void> => {
    setOpening(true)
    try {
      if (await openBotAssistant(hostScope.target, bots)) {
        closeSettingsPage()
      } else {
        setFailed(true)
      }
    } catch {
      setFailed(true)
    }
    setOpening(false)
  }
  if (!settings) {
    return null
  }
  const commit = (): void => {
    const value = Number(draft)
    setDraft(null)
    if (Number.isInteger(value) && value >= 1 && value <= ASSISTANT_MAX_WORKERS_LIMIT) {
      void save({ maxWorkers: value })
    }
  }
  return (
    <SettingsGroup>
      <SettingsSwitchRow
        label={t('settings.assistant.title', 'Assistant chat')}
        description={t(
          'settings.assistant.description',
          'Open a separate conversation with your Lead Bot. The Assistant can delegate tasks and show running work above the message box.'
        )}
        checked={settings.enabled}
        ariaLabel={t('settings.assistant.title', 'Assistant chat')}
        onChange={() => void save({ enabled: !settings.enabled })}
      />
      {settings.enabled ? (
        <SettingsRow
          label={t('assistant.title', 'Assistant')}
          description={
            failed
              ? t(
                  'settings.assistant.unavailable',
                  'The Assistant could not open. Check that this computer has one active Claude Lead Bot.'
                )
              : undefined
          }
          control={
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={opening}
              onClick={() => void open()}
            >
              {t('settings.assistant.open', 'Open Assistant')}
            </Button>
          }
        />
      ) : null}
      {settings.enabled ? (
        <SettingsRow
          label={t('settings.assistant.limit', 'Workers at once')}
          description={t(
            'settings.assistant.limitDescription',
            'The Assistant starts at most this many; the rest wait as queued.'
          )}
          control={
            <Input
              type="number"
              min={1}
              max={ASSISTANT_MAX_WORKERS_LIMIT}
              className="w-20"
              value={draft ?? String(settings.maxWorkers)}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  commit()
                }
              }}
              aria-label={t('settings.assistant.limit', 'Workers at once')}
            />
          }
        />
      ) : null}
      {settings.holdTestFolders.length > 0 ? (
        <SettingsRow
          label={t('settings.assistant.holdTest', 'Hold test folders')}
          description={t(
            'settings.assistant.holdTestDescription',
            "For one real test only: chats started inside these folders ask before going live, deleting or sending, as the Assistant's workers do. Set in assistant-chat.json beside the profile."
          )}
          control={
            <span className="max-w-64 truncate text-sm text-muted-foreground">
              {settings.holdTestFolders.join(', ')}
            </span>
          }
        />
      ) : null}
    </SettingsGroup>
  )
}
