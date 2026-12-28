import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useTranslate } from '@/i18n/use-translate'
import type { ClaudeSubscriptionSource } from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { stateText, subscriptionServiceState } from './SubscriptionServiceView'
import { SubscriptionPreferredRow } from './SubscriptionPreferredRow'
import type { ClaudeSubscriptionOverviewState } from './use-claude-subscription-overview'

type Translate = ReturnType<typeof useTranslate>

/** The one line under the choice: what is in use now. Plain words, and why when the CRM cannot give a subscription. */
function inUseText(
  overview: Extract<ClaudeSubscriptionOverviewState, { kind: 'ready' }>['overview'],
  t: Translate
): string {
  const { status, list } = overview
  if (list.setup !== 'ready' || !status.signedIn) {
    return t(
      'settings.subscription.source.noCrm',
      'In use now: this computer’s own Claude login. Subscriptions from the CRM are not available here yet.'
    )
  }
  if (status.source === 'local') {
    return t(
      'settings.subscription.source.inUseLocal',
      'In use now: this computer’s own Claude login, the account chosen on the Local tab.'
    )
  }
  const state = subscriptionServiceState(overview)
  if (state === 'ready') {
    return t(
      'settings.subscription.source.inUseCrm',
      'In use now: the subscription the CRM gives each chat.'
    )
  }
  return `${t(
    'settings.subscription.source.crmFallback',
    'Chosen: CRM. For now chats use this computer’s own Claude login.'
  )} ${stateText(state, t)}`
}

/** "Claude chats use": Local (this computer's own Claude login) or CRM (the subscription the CRM gives). Above the two tabs. */
export function ClaudeSourceChoice({
  state,
  signedOutOfLocal,
  onChange,
  onChoosePreferred
}: {
  state: ClaudeSubscriptionOverviewState
  /** No Claude login is signed in on this computer, as far as Orca can tell. */
  signedOutOfLocal: boolean
  onChange: (source: ClaudeSubscriptionSource) => Promise<void>
  /** Saves the person's choice of subscription (null: Automatic). */
  onChoosePreferred: Parameters<typeof SubscriptionPreferredRow>[0]['onChoose']
}): React.JSX.Element | null {
  const t = useTranslate()
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [failed, setFailed] = useState(false)
  if (state.kind !== 'ready') {
    return null
  }
  const { overview } = state
  const available = overview.list.setup === 'ready' && overview.status.signedIn
  const source = overview.status.source
  const change = (next: ClaudeSubscriptionSource): void => {
    setConfirming(false)
    setFailed(false)
    setBusy(true)
    void onChange(next)
      .catch(() => setFailed(true))
      .finally(() => setBusy(false))
  }
  const choose = (next: string): void => {
    if ((next !== 'local' && next !== 'crm') || next === source) {
      return
    }
    // Switching to a login that is not there is never silent: the person is asked first.
    if (next === 'local' && signedOutOfLocal) {
      setConfirming(true)
      return
    }
    change(next)
  }
  const nextReply = overview.list.chats.some((row) => row.appliesNextReply)
  return (
    <div data-testid="claude-source-choice" data-source={source} className="mb-6">
      <SettingsGroup>
        <SettingsRow
          label={t('settings.subscription.source.label', 'Claude chats use')}
          description={t(
            'settings.subscription.source.help',
            'Local is this computer’s own Claude login. CRM is the subscription the CRM gives. It covers your chats and workers on this computer, open and new. A reply that is running is never cut.'
          )}
          control={
            <ToggleGroup
              type="single"
              value={source}
              onValueChange={choose}
              disabled={!available || busy}
              aria-label={t('settings.subscription.source.label', 'Claude chats use')}
            >
              <ToggleGroupItem value="local">
                {t('settings.subscription.source.local', 'Local')}
              </ToggleGroupItem>
              <ToggleGroupItem value="crm">
                {t('settings.subscription.source.crm', 'CRM')}
              </ToggleGroupItem>
            </ToggleGroup>
          }
        />
        <div className="space-y-2 pb-3 text-xs text-muted-foreground">
          <p data-testid="claude-source-in-use">
            {inUseText(overview, t)}
            {nextReply
              ? ` ${t(
                  'settings.subscription.source.nextReply',
                  'Chats that are open change from their next reply.'
                )}`
              : ''}
          </p>
          {signedOutOfLocal ? (
            <p data-testid="claude-source-no-local">
              {t(
                'settings.subscription.source.noLocalLogin',
                'No Claude login is signed in on this computer. Sign in on the Local tab before you choose Local.'
              )}
            </p>
          ) : null}
          {confirming ? (
            <div className="flex flex-wrap items-center gap-2" data-testid="claude-source-confirm">
              <span>
                {t(
                  'settings.subscription.source.confirmLocal',
                  'Chats would not be able to answer until a Claude login is signed in. Use Local anyway?'
                )}
              </span>
              <Button type="button" size="sm" variant="outline" onClick={() => change('local')}>
                {t('settings.subscription.source.useLocal', 'Use Local')}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                {t('settings.subscription.source.cancel', 'Cancel')}
              </Button>
            </div>
          ) : null}
          {failed ? (
            <p role="alert">
              {t(
                'settings.subscription.source.failed',
                'The change did not go through. Nothing was changed. Try again.'
              )}
            </p>
          ) : null}
        </div>
        {available ? (
          <SubscriptionPreferredRow overview={overview} onChoose={onChoosePreferred} />
        ) : null}
      </SettingsGroup>
    </div>
  )
}
