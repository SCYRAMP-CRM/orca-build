// The panel's list side: the three views, the counts, Now or Done, and the issues by group.
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { issueMakerLabel } from './bot-issue-creator'
import { BotItemStatusIcon } from './BotItemStatusIcon'
import { IssueLabel } from './IssueLabel'
import {
  ISSUES_GROUPS,
  ISSUES_VIEWS,
  issueBotName,
  issuesGroupOf,
  type IssuesCounts,
  type IssuesGroup,
  type IssuesView
} from './issues-panel-model'
import type { IssueRow } from './issues-panel-items'
import { updateIssuesPanel, type IssuesScope } from './issues-panel-state'
import { IssuesProgressBar } from './IssuesProgressBar'
import { useBotOwnerOf } from './use-issue-owner'

const CHOICE =
  'rounded-md text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50'

export function issuesViewName(view: IssuesView, t: Translate): string {
  if (view === 'mine') {
    return t('bots.issues.view.mine', 'Created by me')
  }
  return view === 'bot'
    ? t('bots.issues.view.bot', 'Created by bot')
    : t('bots.issues.view.others', 'Created by other people, pending on me')
}

export function issuesGroupName(group: IssuesGroup, t: Translate): string {
  switch (group) {
    case 'needs':
      return t('bots.issues.group.needs', 'Needs you')
    case 'working':
      return t('bots.issues.group.working', 'In progress')
    case 'waiting':
      return t('bots.issues.group.waiting', 'Waiting')
    case 'planned':
      return t('bots.issues.group.planned', 'Planned')
    case 'done':
      return t('bots.issues.group.done', 'Done')
  }
}

/** Why a view has nothing in it, said plainly where the data can't fill it. */
function emptyText(view: IssuesView, filter: 'now' | 'done', t: Translate): string {
  if (view === 'mine') {
    return t(
      'bots.issues.empty.mine',
      'Orca does not record yet that you made an issue yourself. One you make with New issue shows under its bot.'
    )
  }
  if (view === 'others') {
    return t(
      'bots.issues.empty.others',
      'Nothing raised in a teammate’s chat is waiting on you. Issues people add in Agents are not shown here yet.'
    )
  }
  return filter === 'now'
    ? t('bots.issues.empty.now', 'Nothing open here.')
    : t('bots.issues.empty.done', 'Nothing finished yet.')
}

export function IssuesPanelList({
  scope,
  view,
  viewCounts,
  counts,
  filter,
  rows,
  selected,
  loading,
  failed,
  onRetry,
  moreDone
}: {
  scope: IssuesScope
  view: IssuesView
  viewCounts: Record<IssuesView, number>
  counts: IssuesCounts
  filter: 'now' | 'done'
  /** This view's rows, sorted. */
  rows: readonly IssueRow[]
  selected: IssueRow | null
  loading: boolean
  failed: number
  onRetry: () => void
  moreDone: (() => void) | null
}): React.JSX.Element {
  const t = useTranslate()
  const ownerOf = useBotOwnerOf()
  const pick = (patch: Parameters<typeof updateIssuesPanel>[0]): void =>
    updateIssuesPanel({ selected: null, diagram: false, replying: false, ...patch })
  return (
    <>
      <div className="shrink-0 space-y-2 border-b border-border p-3">
        <div className="grid grid-cols-3 gap-1.5">
          {ISSUES_VIEWS.map((entry) => (
            <button
              key={entry}
              type="button"
              aria-pressed={entry === view}
              className={cn(
                CHOICE,
                'flex min-w-0 flex-col items-start gap-0.5 border border-border p-2',
                entry === view && 'bg-accent'
              )}
              onClick={() => pick({ view: entry })}
            >
              <span className="text-sm font-semibold tabular-nums">{viewCounts[entry]}</span>
              <span className="text-xs font-normal leading-tight text-chat-foreground-faint">
                {issuesViewName(entry, t)}
              </span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-3 text-xs text-chat-foreground-faint">
          <span>
            {t('bots.issues.count.asked', '{{total}} asked ({{week}} this week)', {
              total: counts.asked,
              week: counts.askedThisWeek
            })}
          </span>
          <span>
            {t('bots.issues.count.working', '{{total}} working', { total: counts.working })}
          </span>
          <span>{t('bots.issues.count.stuck', '{{total}} stuck', { total: counts.stuck })}</span>
          <span>{t('bots.issues.count.done', '{{total}} done', { total: counts.done })}</span>
        </div>
        <ToggleGroup
          type="single"
          variant="segmented-card"
          size="sm"
          value={filter}
          onValueChange={(next) => (next === 'now' || next === 'done') && pick({ filter: next })}
        >
          <ToggleGroupItem value="now">{t('bots.issues.filter.now', 'Now')}</ToggleGroupItem>
          <ToggleGroupItem value="done">{t('bots.issues.filter.done', 'Done')}</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-2">
        {failed > 0 ? (
          <div className="flex items-center gap-2 px-1 pb-2 text-xs text-chat-foreground-faint">
            <span>
              {t('bots.issues.failed', 'Couldn’t read the issues of {{total}} of the bots.', {
                total: failed
              })}
            </span>
            <Button variant="outline" size="xs" onClick={onRetry}>
              {t('bots.issues.retry', 'Retry')}
            </Button>
          </div>
        ) : null}
        {ISSUES_GROUPS.map((group) => {
          const members = rows.filter((row) => issuesGroupOf(row.item) === group)
          return members.length === 0 ? null : (
            <section key={group} className="pb-2">
              <h3 className="flex justify-between px-2 py-1 text-xs font-medium text-chat-foreground-faint">
                <span>{issuesGroupName(group, t)}</span>
                <span className="tabular-nums">{members.length}</span>
              </h3>
              {members.map((row) => {
                const maker = issueMakerLabel(t, ownerOf(row.bot), issueBotName(row.item))
                const current =
                  row.botKey === selected?.botKey && row.item.uid === selected.item.uid
                return (
                  <button
                    key={`${row.botKey}:${row.item.uid}`}
                    type="button"
                    aria-current={current || undefined}
                    className={cn(CHOICE, 'flex w-full gap-2 px-2 py-1.5', current && 'bg-accent')}
                    onClick={() =>
                      updateIssuesPanel({
                        selected: { botKey: row.botKey, uid: row.item.uid },
                        tab: 'issue',
                        diagram: false,
                        replying: false
                      })
                    }
                  >
                    <span className="mt-1 flex shrink-0">
                      <BotItemStatusIcon status={row.item.status} />
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="line-clamp-2 break-words text-sm">{row.item.title}</span>
                      <span className="flex min-w-0 items-center gap-1.5 text-xs text-chat-foreground-faint">
                        <IssueLabel text={maker} />
                        {view === 'others' ? (
                          <span className="truncate">
                            {row.item.people?.map((person) => person.name).join(', ')}
                          </span>
                        ) : null}
                      </span>
                      <IssuesProgressBar item={row.item} thin />
                    </span>
                  </button>
                )
              })}
            </section>
          )
        })}
        {rows.length === 0 ? (
          <p className="px-2 py-3 text-xs text-chat-foreground-faint">
            {loading ? t('bots.issues.loading', 'Reading issues…') : emptyText(view, filter, t)}
          </p>
        ) : null}
        {scope.kind === 'floor' ? (
          <p className="px-2 pt-1 text-xs text-chat-foreground-faint">
            {t('bots.issues.floorNote', 'Covers the chats open as tabs on this Floor.')}
          </p>
        ) : null}
        {filter === 'done' && moreDone ? (
          <Button variant="ghost" size="xs" onClick={moreDone}>
            {t('bots.issues.moreDone', 'Show more finished')}
          </Button>
        ) : null}
        {scope.kind === 'lead' ? (
          <p className="px-2 pt-1 text-xs text-chat-foreground-faint">
            {t('bots.issues.noGoals', 'CRM goals are not read into Orca yet.')}
          </p>
        ) : null}
      </div>
    </>
  )
}
