import type { RefObject } from 'react'
import { markNextChatOpenInNewTab } from '../layout-page/open-layout-chat'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import { NO_HOME_CHAT_ID } from '../../../../shared/bots/bot-chat-tree-homes'

export type SidebarChatPress = {
  detail: number
  repeat?: boolean
  nativeEvent?: Event
  /** Ctrl or Command held: the chat opens as a new tab of the layout. */
  ctrlKey?: boolean
  metaKey?: boolean
}

/** WebView can count taps on different rows as a double click when the list scrolls. */
export function acceptSidebarChatPress(
  lastTouchRow: RefObject<string | null>,
  chat: Pick<BotChatTreeChat, 'origin' | 'chatId'>,
  event: SidebarChatPress
): boolean {
  if (event.repeat) {
    return false
  }
  const native = event.nativeEvent
  if (!native || !('pointerType' in native) || native.pointerType !== 'touch') {
    return event.detail <= 1
  }
  // The first tap can replace the Home placeholder before the second tap arrives.
  const row = chat.origin === 'home' ? NO_HOME_CHAT_ID : chat.chatId
  const previous = lastTouchRow.current
  lastTouchRow.current = row
  return event.detail <= 1 || (previous !== null && previous !== row)
}

/**
 * Ways to ask for a chat as a new tab of the layout: Ctrl or Command with the press, or a middle press. The middle
 * press and release are read here because the browser sends no auxclick for it on these rows, and the press is held
 * back so the page does not start auto-scroll.
 */
export function newTabPress(
  bot: Parameters<typeof markNextChatOpenInNewTab>[0],
  chat: Parameters<typeof markNextChatOpenInNewTab>[1]
): {
  mark: (event: SidebarChatPress) => void
  middle: (press: () => void) => {
    onMouseDown: (event: { button: number; preventDefault: () => void }) => void
    onMouseUp: (event: { button: number; preventDefault: () => void }) => void
  }
} {
  return {
    mark: (event) => {
      if (event.ctrlKey || event.metaKey) {
        markNextChatOpenInNewTab(bot, chat)
      }
    },
    middle: (press) => ({
      onMouseDown: (event) => {
        if (event.button === 1) {
          event.preventDefault()
        }
      },
      onMouseUp: (event) => {
        if (event.button === 1) {
          event.preventDefault()
          markNextChatOpenInNewTab(bot, chat)
          press()
        }
      }
    })
  }
}
