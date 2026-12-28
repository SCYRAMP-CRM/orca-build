import { useState } from 'react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import {
  clock,
  usageText
} from '@/components/native-chat/claude-subscription/claude-subscription-usage-text'
import type { ClaudeSubscriptionPreferredResult } from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import type { ClaudeSubscriptionOverview } from './use-claude-subscription-overview'

type Translate = ReturnType<typeof useTranslate>
type Outcome = ClaudeSubscriptionPreferredResult['result']

const AUTOMATIC = '__automatic'
const KEY = 'settings.subscription.preferred'

/** What the person's choice means for their chats right now, when it is not simply "they use it". */
function choiceNote(
  overview: ClaudeSubscriptionOverview,
  preferred: string | null,
  t: Translate
): string | null {
  if (!preferred) {
    return null
  }
  const chosen = overview.status.subscriptions.find((entry) => entry.id === preferred)
  if (!chosen) {
    return t(
      `${KEY}.gone`,
      'Your chosen subscription is not in the pool now, so chats use another one.'
    )
  }
  if (chosen.free) {
    return null
  }
  return chosen.freeAt
    ? t(
        `${KEY}.full`,
        '{{name}} is full until {{time}}, so chats use another subscription until it is free.',
        { name: chosen.name, time: clock(chosen.freeAt) }
      )
    : t(
        `${KEY}.off`,
        '{{name}} is not available now, so chats use another subscription until it is.',
        { name: chosen.name }
      )
}

/** The subscriptions the person's chats are on now, by name. */
function inUseNames(overview: ClaudeSubscriptionOverview): string[] {
  return [
    ...new Set(
      overview.list.chats.flatMap((chat) => (chat.subscription ? [chat.subscription.name] : []))
    )
  ]
}

/**
 * "Subscription": which subscription this person's Claude chats use, Automatic or one in the pool. Choosing saves at once;
 * a failed save puts the old choice back. Only the CRM's administrator may choose, and anyone else sees the choice as information.
 */
export function SubscriptionPreferredRow({
  overview,
  onChoose
}: {
  overview: ClaudeSubscriptionOverview
  onChoose: (subscriptionId: string | null) => Promise<Outcome>
}): React.JSX.Element {
  const t = useTranslate()
  const { status } = overview
  const [pending, setPending] = useState<{ id: string | null } | null>(null)
  const [outcome, setOutcome] = useState<'saved' | 'failed' | null>(null)
  const [lastName, setLastName] = useState<string | null>(null)
  const preferred = pending ? pending.id : status.preferred
  const nameOf = (id: string | null): string =>
    id === null
      ? t(`${KEY}.automatic`, 'Automatic')
      : (status.subscriptions.find((entry) => entry.id === id)?.name ??
        t(`${KEY}.notInPool`, 'Chosen subscription (not in the pool)'))
  const label = t(`${KEY}.label`, 'Subscription')
  const known = status.subscriptions.some((entry) => entry.id === preferred)
  const used = inUseNames(overview)

  const choose = (value: string): void => {
    const next = value === AUTOMATIC ? null : value
    if (next === status.preferred) {
      return
    }
    setLastName(nameOf(status.preferred))
    setOutcome(null)
    setPending({ id: next })
    void onChoose(next)
      .then((result) => setOutcome(result === 'saved' ? 'saved' : 'failed'))
      .catch(() => setOutcome('failed'))
      .finally(() => setPending(null))
  }

  const lines: React.ReactNode[] = []
  if (status.source === 'local') {
    lines.push(
      <p key="local" data-testid="subscription-preferred-local">
        {t(
          `${KEY}.local`,
          'Claude chats use this computer’s own login, so no subscription is chosen. Choose CRM above to pick one.'
        )}
      </p>
    )
  } else if (status.canChoose === false) {
    lines.push(
      <p key="admin" data-testid="subscription-preferred-admin-only">
        {t(`${KEY}.adminOnly`, 'Your administrator chooses this in the CRM.')}
      </p>
    )
  } else {
    const note = choiceNote(overview, preferred, t)
    if (outcome === 'failed') {
      lines.push(
        <p key="failed" role="alert" data-testid="subscription-preferred-failed">
          {t(`${KEY}.failed`, 'The change did not go through. Your choice is back to {{name}}.', {
            name: lastName ?? nameOf(status.preferred)
          })}
        </p>
      )
    } else if (outcome === 'saved') {
      lines.push(
        <p key="saved" data-testid="subscription-preferred-saved">
          {t(`${KEY}.saved`, 'Open chats change after their current reply.')}
        </p>
      )
    }
    if (note) {
      lines.push(
        <p key="note" data-testid="subscription-preferred-note">
          {note}
        </p>
      )
    }
  }
  if (used.length > 0 && status.source === 'crm') {
    lines.push(
      <p key="used" data-testid="subscription-preferred-in-use">
        {t(`${KEY}.inUse`, 'Your chats are on: {{names}}.', { names: used.join(', ') })}
      </p>
    )
  }

  const control =
    status.source === 'crm' && status.canChoose === false ? (
      <span className="text-sm" data-testid="subscription-preferred-value">
        {nameOf(status.preferred)}
      </span>
    ) : (
      <Select
        value={preferred ?? AUTOMATIC}
        onValueChange={choose}
        disabled={status.source === 'local' || pending !== null}
      >
        <SelectTrigger
          size="sm"
          className="w-full min-w-44 sm:w-56"
          aria-label={label}
          data-testid="subscription-preferred-select"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem
            value={AUTOMATIC}
            description={t(`${KEY}.automaticHelp`, 'A free subscription for each chat')}
          >
            {t(`${KEY}.automatic`, 'Automatic')}
          </SelectItem>
          {status.subscriptions.map((entry) => (
            <SelectItem
              key={entry.id}
              value={entry.id}
              description={usageText(entry, t) || t(`${KEY}.noUse`, 'Not used yet')}
            >
              {entry.name}
            </SelectItem>
          ))}
          {preferred && !known ? (
            <SelectItem value={preferred} disabled>
              {nameOf(preferred)}
            </SelectItem>
          ) : null}
        </SelectContent>
      </Select>
    )

  return (
    <>
      <SettingsRow
        label={label}
        description={t(
          `${KEY}.help`,
          'The subscription your Claude chats use. Automatic takes a free one for each chat.'
        )}
        control={control}
      />
      {lines.length > 0 ? (
        <div className="space-y-1 pb-3 text-xs text-muted-foreground">{lines}</div>
      ) : null}
    </>
  )
}
