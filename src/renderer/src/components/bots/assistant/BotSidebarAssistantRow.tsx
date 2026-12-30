// The fixed Assistant row above Home 1, under the owner's Lead Bot while the Assistant chat is on.
import { useRef } from 'react'
import { toast } from 'sonner'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { botTarget } from '@/lib/bot-hosts'
import { cn } from '@/lib/class-names'
import { isLeadBotName } from '../../../../../shared/bots/bot-assistant'
import type { BotAssistantMarks } from '../../../../../shared/bots/bot-chat-tree'
import type { Bot } from '../../../../../shared/bot-types'
import { BotChatStatusSlot } from '../BotChatOriginIcon'
import { BotChatRowEnd } from '../BotChatRowControls'
import { SidebarChatName } from '../BotSidebarChatGroup'
import { BOT_CHAT_ROW_CLASS } from '../BotSidebarChats'
import { trailingText } from '../sidebar-chat-trailing'
import { useBotOwnChatTree } from '../use-bot-chat-tree'
import { useBotHomeFrontTab } from '../use-bot-sidebar-older-chats'
import { openBotAssistant } from './assistant-open'
import { useAssistantSettings } from './assistant-settings'

const NO_WORKSPACES: ReadonlySet<string> = new Set()

export function BotSidebarAssistantRow({ bot }: { bot: Bot }): React.JSX.Element | null {
  // Another bot, or a Lead Bot shared by someone else, reads nothing.
  return !bot.shareViewer && isLeadBotName(bot.name) ? <WhileSwitchedOn bot={bot} /> : null
}

function WhileSwitchedOn({ bot }: { bot: Bot }): React.JSX.Element | null {
  const { settings } = useAssistantSettings(botTarget(bot))
  return settings?.enabled ? <AssistantRow bot={bot} /> : null
}

function refusalReason(t: Translate, bot: Bot): string {
  if (bot.paused) {
    return t('assistant.sidebar.paused', 'Lead Bot is paused.')
  }
  return bot.agent === 'claude'
    ? t('assistant.sidebar.severalLeadBots', 'This computer has more than one Lead Bot.')
    : t('assistant.sidebar.needsClaude', 'Lead Bot does not run on Claude.')
}

function stateLabel(t: Translate, live: BotAssistantMarks['live']): string | null {
  if (live === 'replying') {
    return t('bots.chats.replyingState', 'Replying')
  }
  return live === 'needs-you' ? t('bots.chats.waiting', 'Waiting for you') : null
}

function AssistantRow({ bot }: { bot: Bot }): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const marks = useBotOwnChatTree(bot).assistant
  const place = bot.assistantChat
  const front = useBotHomeFrontTab(place?.folderWorkspaceId ?? bot.folderWorkspaceId, NO_WORKSPACES)
  const active =
    !!front &&
    [marks?.chatId, marks?.liveSessionId, place?.sessionId].includes(front.entityId) &&
    (!front.executionHostId || front.executionHostId === bot.hostId)
  const live = marks?.live ?? 'idle'
  const title = t('assistant.title', 'Assistant')
  const trailing = trailingText(
    t,
    marks && marks.lastActiveAt > 0 && live !== 'replying'
      ? { kind: 'time', at: marks.lastActiveAt }
      : null,
    intlLocale
  )
  const opening = useRef(false)
  const failed = (reason: string): void => {
    toast.error(
      t('assistant.sidebar.openFailed', 'The Assistant could not open. {{reason}}', { reason })
    )
  }
  const open = (): void => {
    // A second press while the first is still opening would ask twice.
    if (opening.current) {
      return
    }
    opening.current = true
    void openBotAssistant(botTarget(bot), [bot], () => failed(refusalReason(t, bot)))
      .catch((error: unknown) => failed(error instanceof Error ? error.message : String(error)))
      .then(() => {
        opening.current = false
      })
  }
  return (
    // Indented as the Home rows are, so it lines up with Home 1.
    <div className="ml-4 flex min-w-0 flex-col pointer-coarse:ml-1">
      <div
        role="button"
        data-bot-sidebar-assistant={bot.id}
        aria-label={[title, stateLabel(t, live), trailing].filter(Boolean).join(' · ')}
        aria-current={active ? 'true' : undefined}
        data-current={active ? 'true' : undefined}
        tabIndex={0}
        className={cn(BOT_CHAT_ROW_CLASS, active && 'bg-sidebar-accent')}
        onClick={open}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            if (!event.repeat) {
              open()
            }
          }
        }}
      >
        <BotChatStatusSlot chat={{ origin: 'home', live }} kindLabel={title} />
        <SidebarChatName
          chat={{ unread: marks?.unread ?? false }}
          title={title}
          main={null}
          active={active}
          machine={null}
        />
        {/* Home rows give a touch screen their menu in the time's place; this row has no menu to show. */}
        <BotChatRowEnd
          text={trailing}
          fold={null}
          menu={null}
          className="max-w-[42%] pointer-coarse:hidden"
        />
      </div>
    </div>
  )
}
