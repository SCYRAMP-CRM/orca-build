// One issue in the panel: what it is, its own progress, what it asks of you, its diagram, and its own
// comments and reply box (the same pane its bot's Home tab opens).
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useBotHostOffline } from '@/lib/bot-host-views'
import { botItemWaitsOnOwner, issueMakerLabel } from './bot-issue-creator'
import { BotItemPane } from './BotItemPane'
import { useBotItemStatusName } from './bot-item-status-name'
import { BotItemStatusIcon } from './BotItemStatusIcon'
import { IssueLabel } from './IssueLabel'
import type { IssueRow } from './issues-panel-items'
import { issueBotName, issueProgress, issuesGroupOf } from './issues-panel-model'
import { updateIssuesPanel } from './issues-panel-state'
import { issuesGroupName } from './IssuesPanelList'
import { IssuesPanelPath } from './IssuesPanelPath'
import { IssuesProgressBar, useIssueProgressCaption } from './IssuesProgressBar'
import type { BotItemWalkState } from './use-bot-item-walk'
import { useBotItemView } from './use-bot-item-view'
import { useBotOwnerOf } from './use-issue-owner'

const DAY_MS = 24 * 60 * 60 * 1000

/** The pane steps through nothing here: it opens one issue and Back closes it. */
function singleItemWalk(uid: string): BotItemWalkState {
  return {
    uid,
    place: null,
    pending: false,
    failed: false,
    canStep: () => false,
    open: () => {},
    step: () => {},
    retry: () => {},
    markGone: () => updateIssuesPanel({ replying: false }),
    close: () => null
  }
}

function IssueReply({ row }: { row: IssueRow }): React.JSX.Element {
  const t = useTranslate()
  const offline = useBotHostOffline(row.bot.hostId)
  return (
    <BotItemPane
      key={row.item.uid}
      bot={row.bot}
      uid={row.item.uid}
      listed={row.item}
      walk={singleItemWalk(row.item.uid)}
      offline={offline}
      onBack={() => updateIssuesPanel({ replying: false })}
      backLabel={t('bots.issues.backToIssue', 'Issue')}
      named
    />
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 border-t border-border pt-2">
      <dt className="text-chat-foreground-faint">{label}</dt>
      <dd className="whitespace-pre-wrap break-words">{children}</dd>
    </div>
  )
}

function IssueFacts({
  row,
  diagram,
  now
}: {
  row: IssueRow
  diagram: boolean
  now: number
}): React.JSX.Element {
  const t = useTranslate()
  const statusName = useBotItemStatusName()
  const caption = useIssueProgressCaption()
  const ownerOf = useBotOwnerOf()
  const view = useBotItemView(row.bot, row.item.uid, row.item)
  const item = view.item ?? row.item
  const days = Math.max(0, Math.floor((now - item.createdAt) / DAY_MS))
  const maker = issueMakerLabel(t, ownerOf(row.bot), issueBotName(item))
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">{issuesGroupName(issuesGroupOf(item), t)}</p>
      <article className="space-y-2 rounded-lg border border-border bg-chat-sheet p-3">
        <div className="flex min-w-0 items-center gap-2 text-xs text-chat-foreground-faint">
          <IssueLabel text={maker} />
          <span className="tabular-nums">#{item.number}</span>
        </div>
        <h3 className="break-words text-base font-semibold">{item.title}</h3>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-chat-foreground-faint">
          <span className="flex items-center gap-1.5">
            <BotItemStatusIcon status={item.status} />
            {statusName(item.status)}
          </span>
          <span>
            {days === 0
              ? t('bots.issues.askedToday', 'asked today')
              : t('bots.issues.askedDays', 'asked {{days}}d ago', { days })}
          </span>
        </p>
        <IssuesProgressBar item={item} />
        <p className="text-xs text-chat-foreground-faint">{caption(issueProgress(item))}</p>
        {diagram ? null : (
          <dl className="space-y-2 text-xs">
            {botItemWaitsOnOwner(item) ? (
              <Fact label={t('bots.issues.youDo', 'You have to do')}>
                {item.question?.gist ?? t('bots.issues.youDoPlain', 'Answer in its comments.')}
              </Fact>
            ) : null}
            {item.wait ? (
              <Fact label={t('bots.issues.waitingOn', 'Waiting on')}>{item.wait.text}</Fact>
            ) : null}
            {item.description?.trim() ? (
              <Fact label={t('bots.issues.what', 'What it is')}>
                <span className="line-clamp-8">{item.description.trim()}</span>
              </Fact>
            ) : null}
            {item.doneMeans?.trim() ? (
              <Fact label={t('bots.issues.doneWhen', 'Done when')}>{item.doneMeans.trim()}</Fact>
            ) : null}
          </dl>
        )}
      </article>
      {diagram ? (
        <IssuesPanelPath
          item={item}
          events={view.events}
          eventsRead={view.eventsRead}
          hasEarlier={view.hasEarlier}
          loadEarlier={view.loadEarlier}
        />
      ) : null}
      {view.failed ? (
        <div className="flex items-center gap-2 text-xs text-chat-foreground-faint">
          <span>{t('bots.issues.itemFailed', 'Couldn’t read this issue.')}</span>
          <Button variant="outline" size="xs" onClick={view.retry}>
            {t('bots.issues.retry', 'Retry')}
          </Button>
        </div>
      ) : null}
      <Button variant="outline" size="sm" onClick={() => updateIssuesPanel({ replying: true })}>
        {t('bots.issues.reply', 'Reply and comments')}
      </Button>
    </div>
  )
}

export function IssuesPanelIssue({
  row,
  position,
  diagram,
  replying,
  now
}: {
  row: IssueRow | null
  /** 1-based place in the list on screen; null when the list no longer holds it. */
  position: { index: number; total: number } | null
  diagram: boolean
  replying: boolean
  now: number
}): React.JSX.Element {
  const t = useTranslate()
  if (!row) {
    return (
      <p className="p-4 text-xs text-chat-foreground-faint">
        {t('bots.issues.noIssue', 'No issue to show here.')}
      </p>
    )
  }
  if (replying) {
    return <IssueReply row={row} />
  }
  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <span className="text-xs font-medium">
          {position
            ? t('bots.issues.position', 'Issue {{index}} of {{total}}', position)
            : t('bots.issues.issue', 'Issue')}
        </span>
        <Button
          variant="outline"
          size="xs"
          aria-pressed={diagram}
          onClick={() => updateIssuesPanel({ diagram: !diagram })}
        >
          {diagram
            ? t('bots.issues.backToDetails', 'Back to issue')
            : t('bots.issues.diagram', 'Diagram')}
        </Button>
      </div>
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-3">
        <div className="mx-auto w-full max-w-3xl">
          <IssueFacts key={`${row.botKey}:${row.item.uid}`} row={row} diagram={diagram} now={now} />
        </div>
      </div>
    </>
  )
}
