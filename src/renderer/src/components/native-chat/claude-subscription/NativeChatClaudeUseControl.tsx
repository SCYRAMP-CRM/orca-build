// The chat's use label: how much of the week the login this chat is on has used, "42% (CRM)" or "42% (Local)". Pressing it
// shows the week and the 5-hour window with their resets. It never shows a subscription's name, and it asks nobody new.

import { useContext } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import type { ClaudeChatUseWindow } from '../../../../../shared/claude-subscriptions/claude-chat-login-use'
import { clock } from './claude-subscription-usage-text'
import { NativeChatClaudeSubscriptionContext } from './native-chat-claude-subscription'

const KEY = 'components.native-chat.claudeSubscription.use'
const UNKNOWN = '–'

const percentText = (seen: ClaudeChatUseWindow | null): string =>
  seen ? `${Math.round(seen.percent)}%` : UNKNOWN

export function NativeChatClaudeUseControl(): React.JSX.Element | null {
  const t = useTranslate()
  const control = useContext(NativeChatClaudeSubscriptionContext)
  const use = control?.status.chatUse
  if (!control || !use) {
    return null
  }
  const login = use.login === 'crm' ? t(`${KEY}.crm`, 'CRM') : t(`${KEY}.local`, 'Local')
  const label = `${percentText(use.week)} (${login})`
  const rows = [
    { id: 'week', title: t(`${KEY}.week`, 'Weekly'), seen: use.week },
    { id: 'five-hour', title: t(`${KEY}.fiveHour`, '5-hour'), seen: use.fiveHour }
  ]
  return (
    <Popover
      onOpenChange={(open) => {
        if (open) {
          void control.refresh()
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex h-6 items-center whitespace-nowrap rounded px-1 text-xs tabular-nums text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-8"
          aria-label={t(`${KEY}.label`, 'Claude use: {{value}} this week', { value: label })}
          data-testid="claude-chat-use"
          // A read-only readout: pressing it must not pull focus out of the message box.
          onMouseDown={(event) => event.preventDefault()}
        >
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        className="w-64"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <div className="flex flex-col gap-2 p-3 text-xs" data-testid="claude-chat-use-details">
          {rows.map((row) => (
            <div key={row.id} className="flex flex-col">
              <div className="flex items-baseline justify-between gap-3 text-sm text-foreground">
                <span>{row.title}</span>
                <span className="tabular-nums">{percentText(row.seen)}</span>
              </div>
              <span className="text-muted-foreground">
                {row.seen?.resetsAt
                  ? t(`${KEY}.resets`, 'Resets {{time}}', { time: clock(row.seen.resetsAt) })
                  : t(`${KEY}.resetUnknown`, 'Reset time not known yet')}
              </span>
            </div>
          ))}
          <p className="border-t border-border pt-2 text-muted-foreground">
            {use.login === 'crm'
              ? t(`${KEY}.onCrm`, 'This chat runs on a subscription from the CRM.')
              : t(`${KEY}.onLocal`, "This chat runs on this computer's own Claude login.")}
          </p>
        </div>
      </PopoverContent>
    </Popover>
  )
}
