// The Lead Bot's Items as one queue: every bot of its owner, each row labelled with whose bot made it
// and acting on its bot. Each bot's items are read and written as its own; nothing is copied or moved.
import React, { useEffect, useMemo, useState } from 'react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useRightSidebarGutterResize } from '@/components/right-sidebar/layout/right-sidebar-gutter-resize'
import { useTranslate } from '@/i18n/use-translate'
import { useBots } from '@/lib/bot-catalog'
import { botRefKey, callBotRpc } from '@/lib/bot-hosts'
import { useNow } from '@/lib/window-activity/use-now'
import { RuntimeRpcCallError } from '@/runtime/rpc/calls/runtime-rpc-result'
import type { Bot } from '../../../../shared/bot-types'
import { BOT_ITEM_GROUP_IDS, type BotItemFilter } from '../../../../shared/bots/bot-item-groups'
import { botItemWalkReturnRow } from '../../../../shared/bots/bot-item-walk'
import type { BotItem } from '../../../../shared/bots/bot-items'
import { isNamedLeadBot } from '../../../../shared/bots/lead-bot'
import {
  BotGroupFacePicturesContext,
  useBotGroupFacePictures
} from './items/bot-group-face-pictures'
import { botItemCreator } from './items/bot-issue-creator'
import { useBotItemOpenRequest, usePendingBotItemOpenRequest } from './items/bot-item-open'
import { BotItemPane } from './items/BotItemPane'
import { botItemChatName } from './items/BotItemsFilter'
import { BotItemsList } from './items/BotItemsList'
import { BotItemsLoading } from './items/BotItemsLoading'
import { BotItemsReadFailed } from './items/BotItemsReadFailed'
import { useBotItemBackFocus } from './items/use-bot-item-back-focus'
import { useBotItemWalk } from './items/use-bot-item-walk'
import { useBotGroupItems } from './use-bot-group-items'

const EVERY_ITEM: BotItemFilter = { chatIds: null, botIds: null, needsYou: false }

/** The host turns the merge read away for a moment while it re-checks who may see what, often just
 *  as the panel's other reads go out. */
const ASK_AGAIN_MS = [300, 1000, 3000]

/** The host's last answer per bot, so a panel that mounts again knows which list it is at once. */
const lastMergedIds = new Map<string, readonly string[]>()

/** Asks the host which bots the queue merges, again after a moment's refusal. An empty answer is an
 *  older host or a teammate's view: the bot's own list stays. Returns what stops the asking. */
function askMergedBotIds(
  hostId: Bot['hostId'],
  botId: string,
  onAnswer: (botIds: readonly string[] | null) => void
): () => void {
  let live = true
  let timer: ReturnType<typeof setTimeout> | undefined
  const ask = (retries: number): void => {
    callBotRpc<{ botIds: string[] }>({ hostId }, 'bots.items.owner.merged', { botId })
      .then((result) => {
        if (live) {
          onAnswer(result.botIds)
        }
      })
      .catch((error: unknown) => {
        if (!live) {
          return
        }
        const refused = error instanceof RuntimeRpcCallError && error.code === 'unavailable'
        if (refused && retries < ASK_AGAIN_MS.length) {
          timer = setTimeout(() => ask(retries + 1), ASK_AGAIN_MS[retries])
          return
        }
        onAnswer(null)
      })
  }
  ask(0)
  return () => {
    live = false
    clearTimeout(timer)
  }
}

/** The bots the Lead Bot's queue merges, as its host names them; null for every other bot. `asking`
 *  while the host hasn't said yet. */
function useLeadBotMembers(bot: Bot): { members: readonly Bot[] | null; asking: boolean } {
  const lead = isNamedLeadBot(bot)
  const bots = useBots(lead)
  const { hostId, id } = bot
  const key = botRefKey(bot)
  const [read, setRead] = useState<{ key: string; botIds: readonly string[] } | null>(() => {
    const botIds = lastMergedIds.get(key)
    return botIds ? { key, botIds } : null
  })
  const count = bots.length
  useEffect(() => {
    if (!lead) {
      return
    }
    // A new or removed bot changes what the queue holds.
    return askMergedBotIds(hostId, id, (botIds) => {
      if (botIds) {
        lastMergedIds.set(key, botIds)
        setRead({ key, botIds })
      } else {
        setRead((last) => (last?.key === key ? last : { key, botIds: [] }))
      }
    })
  }, [lead, hostId, id, key, count])
  const answer = read?.key === key ? read : null
  const members = useMemo(() => {
    if (!lead || !answer || answer.botIds.length < 2) {
      return null
    }
    return bots.filter((entry) => entry.hostId === hostId && answer.botIds.includes(entry.id))
  }, [lead, answer, bots, hostId])
  return { members, asking: lead && !answer }
}

/** `children` is the bot's own Activity; the Lead Bot also offers every bot's items as one list. */
export function LeadBotActivity({
  bot,
  children
}: {
  bot: Bot
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const { members, asking } = useLeadBotMembers(bot)
  const [view, setView] = useState<'all' | 'own'>('all')
  // The bot's own list can't show another bot's item, so an ask for one goes to All bots.
  const openAsk = usePendingBotItemOpenRequest(bot)
  if (view === 'own' && openAsk?.ownerBotId && openAsk.ownerBotId !== bot.id) {
    setView('all')
  }
  // Neither list is drawn before the host says which this is: the one drawn first takes an ask to
  // open an item, and loses it when the other replaces it.
  if (asking) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-hidden pl-3.5 pr-2 py-3">
        <BotItemsLoading />
      </div>
    )
  }
  if (!members) {
    return <>{children}</>
  }
  return (
    <>
      <div className="shrink-0 pl-3.5 pr-2 pt-2">
        <ToggleGroup
          type="single"
          variant="segmented-card"
          size="sm"
          value={view}
          onValueChange={(next) => (next === 'all' || next === 'own') && setView(next)}
        >
          <ToggleGroupItem value="all">{t('bots.items.lead.all', 'All bots')}</ToggleGroupItem>
          <ToggleGroupItem value="own">
            {t('bots.items.lead.own', '{{bot}} only', { bot: bot.name })}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      {view === 'all' ? <AllBotItems bot={bot} members={members} /> : children}
    </>
  )
}

function AllBotItems({ bot, members }: { bot: Bot; members: readonly Bot[] }): React.JSX.Element {
  const t = useTranslate()
  const clock = useNow(60_000)
  const merged = useBotGroupItems(members, EVERY_ITEM, clock)
  const facePictures = useBotGroupFacePictures()
  useEffect(() => facePictures.retain(members), [facePictures, members])
  const [returnTo, setReturnTo] = useState<string | null>(null)
  // The item last asked for, and its bot where the ask knew it.
  const [asked, setAsked] = useState<{ uid: string; botId: string | null } | null>(null)
  const walk = useBotItemWalk(merged.list, `lead:${botRefKey(bot)}`)
  const openItem = (uid: string, ownerBotId?: string): void => {
    setReturnTo(null)
    setAsked({ uid, botId: ownerBotId ?? null })
    walk.open(uid)
  }
  useBotItemOpenRequest(bot, openItem)
  const back = (): void => {
    setAsked(null)
    const left = walk.close()
    const listed = BOT_ITEM_GROUP_IDS.flatMap((group) =>
      merged.list.groups[group].map((item) => item.uid)
    )
    setReturnTo(left ? botItemWalkReturnRow(left.walk, left.uid, listed) : null)
  }
  const scroll = React.useRef<HTMLDivElement | null>(null)
  const gutterResize = useRightSidebarGutterResize(scroll)
  // An item no list holds (a closed one not paged in) still opens: under the bot the ask named, or
  // under this bot, whose own cards name none, once every list is read.
  const askedBot =
    asked && asked.uid === walk.uid
      ? asked.botId
        ? (members.find((entry) => entry.id === asked.botId) ?? null)
        : merged.ready
          ? bot
          : null
      : null
  const openBot = walk.uid ? (merged.botOfUid(walk.uid) ?? askedBot) : null
  useBotItemBackFocus(openBot !== null, scroll)
  const placeOf = useMemo(() => {
    const names = new Map(members.map((entry) => [entry.id, entry.name]))
    // The row's label names the maker; the bot holding the item is named only when it is another.
    return (item: BotItem): string => {
      const creator = botItemCreator(item)
      const chat = botItemChatName(item.chat, t)
      return creator.kind === 'bot' && creator.botId === item.owner.botId
        ? chat
        : `${names.get(item.owner.botId) ?? item.owner.name ?? ''} · ${chat}`
    }
  }, [members, t])
  const rows = merged.shown.length + merged.needs.length + merged.stoppedForSignIn.length > 0
  return (
    <BotGroupFacePicturesContext.Provider value={facePictures}>
      {merged.readers}
      {walk.uid && openBot ? (
        <BotItemPane
          bot={openBot}
          uid={walk.uid}
          listed={merged.shown.find((item) => item.uid === walk.uid)}
          walk={walk}
          offline={merged.offline}
          onBack={back}
          named
        />
      ) : (
        <div
          data-bot-items-scroller=""
          data-bot-home-panel=""
          tabIndex={-1}
          className="@container scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto pl-3.5 pr-2 py-3 outline-none"
          {...gutterResize}
        >
          <fieldset disabled={merged.offline} className="contents">
            {merged.failedRetry ? (
              <BotItemsReadFailed stale={merged.ready} onRetry={merged.failedRetry} />
            ) : null}
            <BotItemsList
              allClear={null}
              bot={{
                foldKey: `lead:${bot.id}`,
                botOf: merged.botOf,
                seenOf: merged.seenOf,
                needBot: merged.needBot,
                placeOf
              }}
              groups={merged.list.groups}
              seenEventId=""
              closedTotal={merged.list.closedTotal}
              onMoreClosed={merged.list.loadMoreClosed}
              staleDays={null}
              now={clock}
              focusUid={returnTo}
              onOpen={(item) => openItem(item.uid)}
              asks={{
                needs: merged.needs,
                stoppedForSignIn: merged.stoppedForSignIn,
                itemOf: merged.itemOf
              }}
              offline={merged.offline}
              focusFallback={scroll}
              scroller={scroll}
            />
            {!merged.ready && !rows && !merged.failedRetry ? <BotItemsLoading /> : null}
          </fieldset>
        </div>
      )}
    </BotGroupFacePicturesContext.Provider>
  )
}
