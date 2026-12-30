// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot } from '../../../../shared/bot-types'
import { RuntimeRpcCallError } from '@/runtime/rpc/calls/runtime-rpc-result'
import { LeadBotActivity } from './BotLeadItemsPanel'
import { openBotItem, useBotItemOpenRequest } from './items/bot-item-open'

type StandInHost = {
  bots: { id: string; hostId: string; name: string }[]
  merged: ReturnType<typeof vi.fn<() => Promise<{ botIds: string[] }>>>
  /** Which bot's list holds each item. */
  holders: Record<string, string>
}

const host = vi.hoisted((): StandInHost => ({ bots: [], merged: vi.fn(), holders: {} }))

vi.mock('@/store', () => ({
  useAppStore: { getState: () => ({ setRightSidebarTab: () => {}, setRightSidebarOpen: () => {} }) }
}))
vi.mock('@/lib/bot-hosts', () => ({
  botRefKey: (bot: { hostId: string; id: string }) => `${bot.hostId}:${bot.id}`,
  callBotRpc: () => host.merged()
}))
vi.mock('@/lib/bot-catalog', () => ({
  useBots: () => host.bots,
  readBots: () => host.bots
}))
vi.mock('@/i18n/use-translate', () => ({
  useTranslate: () => (_key: string, fallback: string, values?: { bot?: string }) =>
    fallback.replace('{{bot}}', values?.bot ?? '')
}))
vi.mock('@/lib/window-activity/use-now', () => ({ useNow: () => 0 }))
vi.mock('@/components/right-sidebar/layout/right-sidebar-gutter-resize', () => ({
  useRightSidebarGutterResize: () => ({})
}))
vi.mock('./items/bot-group-face-pictures', async () => {
  const { createContext } = await import('react')
  return {
    BotGroupFacePicturesContext: createContext(null),
    useBotGroupFacePictures: () => ({ retain: () => {} })
  }
})
vi.mock('./items/use-bot-item-back-focus', () => ({ useBotItemBackFocus: () => {} }))
vi.mock('./items/BotItemsFilter', () => ({ botItemChatName: () => 'Home Chat' }))
vi.mock('./items/BotItemsList', () => ({ BotItemsList: () => <p>every bot’s list</p> }))
vi.mock('./items/BotItemPane', () => ({
  BotItemPane: ({ bot, uid }: { bot: Bot; uid: string }) => <p>{`page ${uid} of ${bot.id}`}</p>
}))
vi.mock('./use-bot-group-items', async () => {
  const { BOT_ITEM_GROUP_IDS } = await import('../../../../shared/bots/bot-item-groups')
  const groups = Object.fromEntries(BOT_ITEM_GROUP_IDS.map((id) => [id, []]))
  return {
    useBotGroupItems: () => ({
      readers: null,
      list: { groups, closedTotal: 0, loadMoreClosed: null, closedEnded: true },
      botOfUid: (uid: string) => host.bots.find((bot) => bot.id === host.holders[uid]) ?? null,
      ready: true,
      shown: [],
      needs: [],
      stoppedForSignIn: [],
      offline: false,
      failedRetry: null
    })
  }
})

let next = 0
let lead: Bot
let designer: Bot

const refused = (code: string): RuntimeRpcCallError =>
  new RuntimeRpcCallError({ id: 'r', ok: false, error: { code, message: code } })

/** The bot's own Activity, which takes an ask for its bot as BotActivityPanel's tab does. */
function OwnActivity({ bot }: { bot: Bot }): React.JSX.Element {
  const [uid, setUid] = useState<string | null>(null)
  useBotItemOpenRequest(bot, setUid)
  return <p>{uid ? `page ${uid} of ${bot.id}` : 'own list'}</p>
}

const renderPanel = (bot: Bot = lead): void => {
  render(
    <LeadBotActivity bot={bot}>
      <OwnActivity bot={bot} />
    </LeadBotActivity>
  )
}

const settle = (ms = 0): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

describe('Open on a question, in the Lead Bot’s panel', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // A new Lead Bot each time: the panel remembers the host's last answer per bot.
    next += 1
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the panel reads only these fields.
    lead = { id: `lead-${next}`, hostId: 'local', name: 'Lead Bot' } as Bot
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: as above.
    designer = { id: `designer-${next}`, hostId: 'local', name: 'Designer' } as Bot
    host.bots = [lead, designer]
    host.holders = { mine: lead.id, theirs: designer.id }
    host.merged.mockReset()
    host.merged.mockResolvedValue({ botIds: [lead.id, designer.id] })
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  // The sidebar was closed or on another tab: Open shows the panel, which mounts with the ask.
  it('shows the item when the panel mounts with the ask', async () => {
    openBotItem(lead, 'mine')
    renderPanel()
    await settle()
    expect(screen.queryByText(`page mine of ${lead.id}`)).not.toBeNull()
    expect(screen.queryByText('every bot’s list')).toBeNull()
  })

  it('shows another bot’s item under that bot', async () => {
    openBotItem(lead, 'theirs', designer.id)
    renderPanel()
    await settle()
    expect(screen.queryByText(`page theirs of ${designer.id}`)).not.toBeNull()
  })

  it('asks again when the host is re-checking access, and still shows the item', async () => {
    host.merged.mockRejectedValueOnce(refused('unavailable'))
    openBotItem(lead, 'mine')
    renderPanel()
    await settle()
    expect(screen.queryByText('own list')).toBeNull()
    await settle(300)
    expect(host.merged).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(`page mine of ${lead.id}`)).not.toBeNull()
    expect(screen.queryByText('All bots')).not.toBeNull()
  })

  it('falls back to the bot’s own list, which takes the ask, when the host keeps refusing', async () => {
    host.merged.mockRejectedValue(refused('unavailable'))
    openBotItem(lead, 'mine')
    renderPanel()
    await settle(300 + 1000 + 3000)
    expect(host.merged).toHaveBeenCalledTimes(4)
    expect(screen.queryByText(`page mine of ${lead.id}`)).not.toBeNull()
    expect(screen.queryByText('All bots')).toBeNull()
  })

  it('does not ask an older host again', async () => {
    host.merged.mockRejectedValue(refused('method_not_found'))
    openBotItem(lead, 'mine')
    renderPanel()
    await settle()
    expect(host.merged).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(`page mine of ${lead.id}`)).not.toBeNull()
  })

  it('goes to All bots from the bot’s own view for another bot’s item', async () => {
    renderPanel()
    await settle()
    fireEvent.click(screen.getByText('Lead Bot only'))
    expect(screen.queryByText('own list')).not.toBeNull()
    await act(async () => openBotItem(lead, 'theirs', designer.id))
    expect(screen.queryByText(`page theirs of ${designer.id}`)).not.toBeNull()
  })

  it('stays in the bot’s own view for its own item', async () => {
    renderPanel()
    await settle()
    fireEvent.click(screen.getByText('Lead Bot only'))
    await act(async () => openBotItem(lead, 'mine', lead.id))
    expect(screen.queryByText(`page mine of ${lead.id}`)).not.toBeNull()
    expect(screen.getByText('Lead Bot only').getAttribute('data-state')).toBe('on')
  })

  // A closed item no list has paged in, asked for by a card that names no bot.
  it('opens an item no list holds under the Lead Bot', async () => {
    renderPanel()
    await settle()
    await act(async () => openBotItem(lead, 'closed-long-ago'))
    expect(screen.queryByText(`page closed-long-ago of ${lead.id}`)).not.toBeNull()
  })

  it('draws another bot’s own Activity at once, asking the host nothing', () => {
    openBotItem(designer, 'theirs')
    renderPanel(designer)
    expect(screen.queryByText(`page theirs of ${designer.id}`)).not.toBeNull()
    expect(host.merged).not.toHaveBeenCalled()
  })
})
