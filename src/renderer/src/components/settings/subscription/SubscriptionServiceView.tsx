import { ExternalLink, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { samCrmEnabled, samCrmUrl } from '@/web/routes/sam-crm-route'
import {
  clock,
  usageText
} from '@/components/native-chat/claude-subscription/NativeChatClaudeSubscriptionControl'
import type {
  ClaudeChatOwnLoginReason,
  ClaudeSubscriptionChatRow
} from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import type {
  ClaudeSubscriptionOverview,
  ClaudeSubscriptionOverviewState
} from './use-claude-subscription-overview'

type Translate = ReturnType<typeof useTranslate>

/** What the service line says: one state, in plain words. */
export type SubscriptionServiceState =
  | 'not-set-up'
  | 'not-signed-in'
  | 'after-restart'
  | 'service-down'
  | 'not-allowed'
  | 'nothing-free'
  | 'none-in-pool'
  | 'ready'

export function subscriptionServiceState(
  overview: ClaudeSubscriptionOverview
): SubscriptionServiceState {
  const { status, list } = overview
  if (list.setup !== 'ready') {
    return list.setup
  }
  if (!status.signedIn) {
    return 'not-signed-in'
  }
  if (status.problem !== null) {
    return 'service-down'
  }
  if (status.allowed === false) {
    return 'not-allowed'
  }
  if (status.subscriptions.length === 0) {
    // Allowed, but the service lists none: none is in the pool, whether or not any is stored in the CRM.
    return 'none-in-pool'
  }
  return status.subscriptions.every((entry) => !entry.free) ? 'nothing-free' : 'ready'
}

export function stateText(state: SubscriptionServiceState, t: Translate): string {
  switch (state) {
    case 'not-set-up':
      return t(
        'settings.subscription.service.notSetUp',
        'Team subscriptions are not set up on this computer. Claude chats use this computer’s own login.'
      )
    case 'not-signed-in':
      return t(
        'settings.subscription.service.notSignedIn',
        'Not connected: this computer holds no CRM sign-in. Claude chats use its own login.'
      )
    case 'after-restart':
      return t(
        'settings.subscription.service.afterRestart',
        'Not connected: Orca was restarted here and keeps no sign-in. Open Orca in your browser to connect again.'
      )
    case 'service-down':
      return t(
        'settings.subscription.service.down',
        'Not connected: the subscription service did not answer. Claude chats use this computer’s own login.'
      )
    case 'not-allowed':
      return t(
        'settings.subscription.service.notAllowed',
        'Connected, but you have not been given access. Ask an administrator to allow you.'
      )
    case 'nothing-free':
      return t(
        'settings.subscription.service.nothingFree',
        'Connected. No subscription is free now.'
      )
    case 'none-in-pool':
      return t(
        'settings.subscription.service.nonePooled',
        'Connected and allowed, but no subscription is in the pool yet.'
      )
    default:
      return t('settings.subscription.service.connected', 'Connected.')
  }
}

function reasonText(reason: ClaudeChatOwnLoginReason | null, t: Translate): string {
  switch (reason) {
    case 'not-yours':
      return t('settings.subscription.chat.notYours', 'Started for someone else.')
    case 'not-covered':
      return t('settings.subscription.chat.notCovered', 'Its setup cannot use a subscription.')
    case 'claude-too-old':
      return t('settings.subscription.chat.tooOld', 'Claude Code is too old for subscriptions.')
    case 'not-allowed':
      return t('settings.subscription.chat.notAllowed', 'You have not been given access.')
    case 'none-free':
      return t('settings.subscription.chat.noneFree', 'No subscription was free.')
    case 'service-unavailable':
      return t('settings.subscription.chat.unavailable', 'The service did not answer.')
    case 'not-signed-in':
      return t('settings.subscription.chat.notSignedIn', 'No CRM sign-in.')
    case 'chose-local':
      return t('settings.subscription.chat.choseLocal', 'You chose Local for your Claude chats.')
    default:
      return t('settings.subscription.chat.notStarted', 'Not decided yet.')
  }
}

function ChatLine({ row, t }: { row: ClaudeSubscriptionChatRow; t: Translate }): React.JSX.Element {
  const name = row.name ?? t('settings.subscription.chat.unnamed', 'Claude chat')
  return (
    <li
      data-testid="subscription-chat-row"
      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm"
    >
      <span className="min-w-0 max-w-full truncate">{name}</span>
      <span className="min-w-0 text-xs text-muted-foreground">
        {row.subscription
          ? t('settings.subscription.chat.onSubscription', 'On {{name}}', {
              name: row.subscription.name
            })
          : `${t('settings.subscription.chat.ownLogin', 'This computer’s own login')}. ${reasonText(
              row.reason,
              t
            )}${
              row.reason === 'none-free' && row.nextFreeAt
                ? ` ${t('settings.subscription.chat.freeAt', 'Free {{time}}.', {
                    time: clock(row.nextFreeAt)
                  })}`
                : ''
            }`}
        {row.appliesNextReply
          ? ` ${t('settings.subscription.chat.nextReply', 'Changes with the next reply.')}`
          : ''}
      </span>
    </li>
  )
}

/** The tab's body: only what the host said, shown. A pure view of one read. */
export function SubscriptionServiceView({
  state,
  onRefresh
}: {
  state: ClaudeSubscriptionOverviewState
  onRefresh: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const refreshing = state.kind === 'ready' && state.refreshing
  const crmButton = samCrmEnabled() ? (
    <Button type="button" variant="outline" size="sm" asChild>
      <a href={samCrmUrl(window.location.pathname, '/subscriptions')}>
        <ExternalLink className="size-3.5" aria-hidden />
        {t('settings.subscription.service.openCrm', 'Open CRM Subscriptions')}
      </a>
    </Button>
  ) : null
  const emptyPool =
    state.kind === 'ready' && subscriptionServiceState(state.overview) === 'none-in-pool'
  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onRefresh}
        disabled={state.kind === 'loading' || refreshing}
      >
        <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} aria-hidden />
        {t('settings.subscription.service.refresh', 'Refresh')}
      </Button>
      {emptyPool ? null : crmButton}
    </div>
  )
  if (state.kind !== 'ready') {
    return (
      <div className="space-y-4" data-testid="subscription-service">
        <p className="text-sm text-muted-foreground">
          {state.kind === 'loading'
            ? t('settings.subscription.service.loading', 'Reading the service.')
            : t(
                'settings.subscription.service.unavailable',
                'This computer’s Orca has no subscription service to read.'
              )}
        </p>
        {toolbar}
      </div>
    )
  }
  const { overview } = state
  const { status, list } = overview
  const serviceState = subscriptionServiceState(overview)
  const signedIn = list.setup === 'ready' && status.signedIn
  const showSubscriptions = signedIn && status.problem === null && status.allowed === true
  return (
    <div className="space-y-8" data-testid="subscription-service" data-state={serviceState}>
      <SettingsGroup
        title={t('settings.subscription.service.connection', 'Connection')}
        description={stateText(serviceState, t)}
      >
        {signedIn ? (
          <dl className="divide-y divide-border text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
              <dt>{t('settings.subscription.service.signedInAs', 'Signed in as')}</dt>
              <dd className="min-w-0 truncate text-muted-foreground">
                {status.username ?? t('settings.subscription.service.unknownUser', 'Unknown')}
              </dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
              <dt>{t('settings.subscription.service.access', 'Access')}</dt>
              <dd className="text-muted-foreground">
                {status.allowed === true
                  ? t('settings.subscription.service.allowed', 'Allowed')
                  : status.allowed === false
                    ? t('settings.subscription.service.notAllowedShort', 'Not allowed')
                    : t('settings.subscription.service.accessUnknown', 'Not known yet')}
              </dd>
            </div>
          </dl>
        ) : null}
      </SettingsGroup>
      {showSubscriptions ? (
        <SettingsGroup
          title={t('settings.subscription.service.subscriptions', 'Subscriptions you can use')}
        >
          {status.subscriptions.length === 0 ? (
            <div className="space-y-3 py-3">
              <p className="text-sm text-muted-foreground">
                {t(
                  'settings.subscription.service.noSubscriptions',
                  'No subscription is in the pool yet. Adding one in the CRM is not enough: switch on "In the pool" for it on the CRM Subscriptions page.'
                )}
              </p>
              {crmButton}
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {status.subscriptions.map((choice) => (
                <li
                  key={choice.id}
                  data-testid="subscription-row"
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm"
                >
                  <span className="min-w-0 max-w-full truncate">{choice.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {usageText(choice, t) ||
                      t('settings.subscription.service.noUsage', 'No use reported')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SettingsGroup>
      ) : null}
      {signedIn && status.problem === null ? (
        <SettingsGroup title={t('settings.subscription.service.chats', 'Your Claude chats')}>
          {list.chats.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">
              {t(
                'settings.subscription.service.noChats',
                'No Claude chat has started since this computer’s Orca started.'
              )}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {list.chats.map((row) => (
                <ChatLine key={row.chatId} row={row} t={t} />
              ))}
            </ul>
          )}
        </SettingsGroup>
      ) : null}
      {toolbar}
    </div>
  )
}
