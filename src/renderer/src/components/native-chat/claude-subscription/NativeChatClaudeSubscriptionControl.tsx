// The chat's subscription in the composer bar, and where the person picks another. The CRM sign-in is Orca's own: nothing is typed here.

import { useContext, useState } from 'react'
import { Check, ChevronDown, Ticket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import type {
  ClaudeChatSubscription,
  ClaudeSubscriptionChoice
} from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import {
  NativeChatClaudeSubscriptionContext,
  type NativeChatClaudeSubscription
} from './native-chat-claude-subscription'

type Translate = ReturnType<typeof useTranslate>

export const clock = (at: number): string =>
  new Date(at).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })

function ownLoginText(chat: ClaudeChatSubscription | null, t: Translate): string | null {
  switch (chat?.reason) {
    case 'not-yours':
      return t(
        'components.native-chat.claudeSubscription.notYours',
        'This chat was started for someone else, so it uses this computer’s Claude login.'
      )
    case 'not-covered':
      return t(
        'components.native-chat.claudeSubscription.notCovered',
        'This chat’s Claude setup cannot use a subscription, so it uses your own login.'
      )
    case 'claude-too-old':
      return t(
        'components.native-chat.claudeSubscription.claudeTooOld',
        'Update Claude Code to use subscriptions. This chat uses your own login.'
      )
    case 'not-allowed':
      return t(
        'components.native-chat.claudeSubscription.notAllowed',
        'You have not been given access to subscriptions. This chat uses your own login.'
      )
    case 'none-free':
      return chat.nextFreeAt
        ? t(
            'components.native-chat.claudeSubscription.noneFreeUntil',
            'No subscription is free until {{time}}. This chat uses your own login.',
            { time: clock(chat.nextFreeAt) }
          )
        : t(
            'components.native-chat.claudeSubscription.noneFree',
            'No subscription is free. This chat uses your own login.'
          )
    case 'service-unavailable':
      return t(
        'components.native-chat.claudeSubscription.unavailable',
        'The subscription service did not answer. This chat uses your own login.'
      )
    default:
      return null
  }
}

/** A subscription's use in a few words: 5-hour and week use, or when it is free again. */
export function usageText(choice: ClaudeSubscriptionChoice, t: Translate): string {
  if (!choice.free) {
    return choice.freeAt
      ? t('components.native-chat.claudeSubscription.freeAt', 'Free {{time}}', {
          time: clock(choice.freeAt)
        })
      : t('components.native-chat.claudeSubscription.off', 'Not available')
  }
  return [
    choice.fiveHourPercent === null
      ? null
      : t('components.native-chat.claudeSubscription.fiveHour', '5h {{percent}}%', {
          percent: Math.round(choice.fiveHourPercent)
        }),
    choice.weekPercent === null
      ? null
      : t('components.native-chat.claudeSubscription.week', 'week {{percent}}%', {
          percent: Math.round(choice.weekPercent)
        })
  ]
    .filter(Boolean)
    .join(' · ')
}

function Choices({ control }: { control: NativeChatClaudeSubscription }): React.JSX.Element {
  const t = useTranslate()
  const [busy, setBusy] = useState(false)
  const { status } = control
  const current = status.chat?.subscription?.id
  const why = ownLoginText(status.chat, t)
  const fixed = status.chat?.reason === 'not-yours' || status.chat?.reason === 'not-covered'
  const run = (task: Promise<unknown>): void => {
    setBusy(true)
    void task.catch(() => {}).finally(() => setBusy(false))
  }
  return (
    <div className="flex flex-col gap-2">
      {why ? <p className="text-xs text-muted-foreground">{why}</p> : null}
      {status.problem && !why ? (
        <p className="text-xs text-muted-foreground">{status.problem}</p>
      ) : null}
      {status.chat?.appliesNextReply ? (
        <p className="text-xs text-muted-foreground">
          {t(
            'components.native-chat.claudeSubscription.nextReply',
            'The change applies from the next reply.'
          )}
        </p>
      ) : null}
      <div className="flex flex-col" role="group">
        {status.subscriptions.map((choice) => (
          <Button
            key={choice.id}
            type="button"
            variant="ghost"
            size="sm"
            className="justify-start gap-2"
            aria-pressed={choice.id === current}
            disabled={busy || fixed || (!choice.free && choice.id !== current)}
            onClick={() => run(control.pick(choice.id))}
          >
            <Check className={choice.id === current ? 'size-3.5' : 'invisible size-3.5'} />
            <span className="truncate">{choice.name}</span>
            <span className="ml-auto pl-2 text-xs text-muted-foreground">
              {usageText(choice, t)}
            </span>
          </Button>
        ))}
      </div>
      {status.allowed && status.subscriptions.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t('components.native-chat.claudeSubscription.empty', 'No subscriptions yet.')}
        </p>
      ) : null}
      {status.username ? (
        <span className="truncate text-xs text-muted-foreground">{status.username}</span>
      ) : null}
    </div>
  )
}

export function NativeChatClaudeSubscriptionControl(): React.JSX.Element | null {
  const t = useTranslate()
  const control = useContext(NativeChatClaudeSubscriptionContext)
  if (!control) {
    return null
  }
  const { status } = control
  const title = t('components.native-chat.claudeSubscription.title', 'Claude subscription')
  const label = !status.signedIn
    ? t('components.native-chat.claudeSubscription.ownLogin', 'Own login')
    : (status.chat?.subscription?.name ??
      t('components.native-chat.claudeSubscription.ownLogin', 'Own login'))
  return (
    <Popover onOpenChange={(open) => (open ? void control.refresh() : undefined)}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="xs" aria-label={`${title}: ${label}`}>
          <Ticket className="size-3.5" aria-hidden />
          <span data-composer-label className="max-w-32 truncate">
            {label}
          </span>
          <ChevronDown className="size-3" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        className="w-72 bg-editor-surface p-3"
      >
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">{title}</p>
          {status.signedIn ? (
            <Choices control={control} />
          ) : (
            <p className="text-xs text-muted-foreground">
              {status.problem ??
                t(
                  'components.native-chat.claudeSubscription.notSignedIn',
                  'Team subscriptions need the CRM sign-in that opens Orca. This chat uses this computer’s own Claude login.'
                )}
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
