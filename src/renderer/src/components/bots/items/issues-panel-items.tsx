// The issues one scope covers: each bot's own item list (the shared, read-only host read its Home tab
// uses), merged. It never reads Agents > Issues, whose read lists new tasks there.
import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useBots } from '@/lib/bot-catalog'
import { botRefKey } from '@/lib/bot-hosts'
import {
  sharedBotHostOf,
  useSharedBotHosts
} from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { useAppStore } from '@/store'
import type { Bot } from '../../../../../shared/bot-types'
import { isOpenBotItemStatus, type BotItem } from '../../../../../shared/bots/bot-items'
import { issuesCounts, type IssuesCounts } from './issues-panel-model'
import { selectFloorChatIds, type IssuesScope } from './issues-panel-state'
import { readMoreBotItems, useBotItems, type BotItemsRead } from './use-bot-items'

export type IssueRow = { botKey: string; bot: Bot; item: BotItem }

type BotReport = { bot: Bot; read: BotItemsRead | null; failed: boolean; retry: () => void }

type Report = (botKey: string, report: BotReport | null) => void

const IssuesBotReader = memo(function IssuesBotReader({
  bot,
  report
}: {
  bot: Bot
  report: Report
}): null {
  const { read, state, landed, refreshFailed, retry } = useBotItems(bot)
  const key = botRefKey(bot)
  const failed = state === 'failed' || (refreshFailed && !landed)
  useEffect(() => {
    report(key, { bot, read, failed, retry })
  }, [report, key, bot, read, failed, retry])
  useEffect(() => () => report(key, null), [report, key])
  return null
})

const NO_CHATS: string[] = []

export type ScopeIssues = {
  /** Mount once: it reads every bot in the scope. */
  readers: React.ReactNode
  rows: readonly IssueRow[]
  counts: IssuesCounts
  /** Some bot's first read has not landed. */
  loading: boolean
  /** Bots whose list could not be read. */
  failed: number
  retry: () => void
  /** More finished issues wait on a host; null when all are read. */
  moreDone: (() => void) | null
}

export function useScopeIssues(scope: IssuesScope, now: number): ScopeIssues {
  const bots = useBots()
  const shared = useSharedBotHosts()
  const members = useMemo(() => {
    if (scope.kind === 'bot') {
      return bots.filter((bot) => botRefKey(bot) === scope.botKey)
    }
    // Why `shared`: it is what `sharedBotHostOf` answers from.
    return bots.filter(
      (bot) => !bot.shareViewer && !(shared.length > 0 && sharedBotHostOf(bot.hostId))
    )
  }, [scope, bots, shared])
  const repoId = scope.kind === 'floor' ? scope.repoId : null
  const floorChats = useAppStore(
    useShallow((s) => (repoId ? selectFloorChatIds(s, repoId) : NO_CHATS))
  )
  const [reports, setReports] = useState<ReadonlyMap<string, BotReport>>(new Map())
  const report = useCallback<Report>((botKey, next) => {
    setReports((current) => {
      const copy = new Map(current)
      if (next) {
        copy.set(botKey, next)
      } else {
        copy.delete(botKey)
      }
      return copy
    })
  }, [])
  const reads = useMemo(
    () => members.flatMap((bot) => reports.get(botRefKey(bot)) ?? []),
    [members, reports]
  )
  const rows = useMemo(() => {
    const floor = repoId ? new Set(floorChats) : null
    return reads.flatMap(({ bot, read }) =>
      (read?.items ?? [])
        .filter((item) => !floor || floor.has(item.chat.id))
        .map((item) => ({ botKey: botRefKey(bot), bot, item }))
    )
  }, [reads, repoId, floorChats])
  const counts = useMemo(() => {
    const counted = issuesCounts(
      rows.map((row) => row.item),
      now
    )
    if (repoId) {
      return counted
    }
    // Finished issues are read a page at a time; the host's own totals cover the rest.
    let asked = 0
    let done = 0
    for (const { bot, read } of reads) {
      const totals = Object.values(read?.counts ?? {})
      const own = rows.filter((row) => row.botKey === botRefKey(bot))
      asked += totals.length ? totals.reduce((sum, count) => sum + count, 0) : own.length
      done += read?.counts.done ?? own.filter((row) => !isOpenBotItemStatus(row.item.status)).length
    }
    return { ...counted, asked, done }
  }, [rows, reads, repoId, now])
  const withMore = reads.filter(({ read }) => read?.nextClosedCursor)
  return {
    readers: members.map((bot) => (
      <IssuesBotReader key={botRefKey(bot)} bot={bot} report={report} />
    )),
    rows,
    counts,
    loading: members.some((bot) => {
      const entry = reports.get(botRefKey(bot))
      return !entry || (!entry.read && !entry.failed)
    }),
    failed: reads.filter((entry) => entry.failed).length,
    retry: () => reads.filter((entry) => entry.failed).forEach((entry) => entry.retry()),
    moreDone: withMore.length
      ? () => withMore.forEach(({ bot }) => void readMoreBotItems(bot).catch(() => {}))
      : null
  }
}
