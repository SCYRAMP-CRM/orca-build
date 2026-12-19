import { Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import type { Bot } from '../../../../shared/bot-types'

export function BotQuickButton({ bot }: { bot: Bot }): React.JSX.Element {
  const t = useTranslate()
  return (
    <Button
      type="button"
      size="xs"
      variant="ghost-inset"
      aria-haspopup="dialog"
      aria-label={t('agents.quick.for', 'Quick for {{name}}', { name: bot.name })}
      data-bot-quick={bot.id}
      className="w-full min-w-0 justify-start pointer-coarse:h-10"
      onClick={() =>
        useAppStore.getState().openModal('bot-quick', {
          instanceId: bot.id,
          instanceName: bot.name,
          hostId: bot.hostId
        })
      }
    >
      <Zap aria-hidden className="size-3.5 text-muted-foreground" />
      {t('agents.quick.title', 'Quick')}
    </Button>
  )
}
