import { Fragment, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { callBotRpc } from '@/lib/bot-hosts'
import { useNow } from '@/lib/window-activity/use-now'
import { useTranslate } from '@/i18n/use-translate'
import { insertNativeChatComposerDraftText } from '@/components/native-chat/drafts/native-chat-composer-draft-insertion'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { assistantLineHeader } from '../../../../../shared/bots/assistant-start-rules'
import type { AssistantLiveRow } from '../../../../../shared/bots/bot-assistant-live'
import type { Bot } from '../../../../../shared/bot-types'
import {
  ASSISTANT_STATE_MARK,
  ASSISTANT_STATE_WORDS,
  assistantRowAge,
  assistantRowTarget,
  groupRowsByInstance,
  assistantStripText
} from './assistant-format'
import { useAssistantLive } from './use-assistant-live'

const OPEN_KEY = 'orca.assistant.live.open'

function readOpen(): boolean {
  try {
    return window.localStorage.getItem(OPEN_KEY) !== '0'
  } catch {
    return true
  }
}

/** The live list above the Assistant's message box: open unless its owner folded it. */
export function AssistantLivePanel({
  bot,
  sessionId,
  refreshKey
}: {
  bot: Bot
  sessionId: string
  refreshKey: string
}): React.JSX.Element {
  const t = useTranslate()
  const { live, failed, reload } = useAssistantLive(bot, refreshKey)
  const now = useNow(30_000)
  const [open, setOpen] = useState(readOpen)
  const scope = structuredAgentSessionDraftScopeKey(sessionId)
  const toggle = (): void => {
    const next = !open
    setOpen(next)
    try {
      window.localStorage.setItem(OPEN_KEY, next ? '1' : '0')
    } catch {
      // A browser that keeps nothing keeps it open each time.
    }
  }
  const rows = live?.rows ?? []
  const act = async (body: Record<string, unknown>): Promise<void> => {
    await callBotRpc(bot, 'bots.assistant.act', { botId: bot.id, ...body }).finally(reload)
  }
  // One call on the server: it stops what runs, takes a waiting start out of the line, and puts the item back.
  const undo = async (row: AssistantLiveRow): Promise<void> => {
    await (row.itemUid ? act({ operation: 'undo', item: row.itemUid }) : reload())
  }
  // The owner's own button on a hold, answered the way the worker's own card answers it.
  const decide = async (row: AssistantLiveRow, decision: 'allow' | 'deny'): Promise<void> => {
    const { hold } = row
    if (!hold) {
      return
    }
    try {
      await callBotRpc(bot, 'orchestration.approvalAnswer', {
        dispatch: hold.dispatchId,
        prompt: hold.approvalId,
        decision,
        ...(decision === 'deny' ? { reason: 'Denied by the owner.' } : {})
      })
    } catch {
      // A hold that closed meanwhile turns into history in the next read.
    }
    await reload()
  }
  return (
    <section
      data-assistant-live=""
      aria-label={t('assistant.live.label', 'Running work')}
      className="mx-2 mb-1.5 overflow-hidden rounded-lg border bg-card text-xs"
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 bg-muted/60 px-2.5 py-1.5 text-left"
      >
        {open ? (
          <ChevronDown aria-hidden className="size-3.5 shrink-0" />
        ) : (
          <ChevronRight aria-hidden className="size-3.5 shrink-0" />
        )}
        <span className="font-semibold">{t('assistant.live.title', 'Running work')}</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {live
            ? assistantStripText(rows)
            : failed
              ? t('assistant.live.failed', 'Not read yet')
              : '…'}
        </span>
        {live && live.maxWorkers > 0 ? (
          <span
            className="shrink-0 text-muted-foreground"
            title={t('assistant.live.limit', 'Workers at once')}
          >
            {live.running}/{live.maxWorkers}
          </span>
        ) : null}
      </button>
      {open ? (
        <ul className="max-h-[34vh] divide-y overflow-y-auto scrollbar-sleek">
          {live && live.maxWorkers > 0 ? (
            <li data-assistant-line="" className="px-2.5 py-1 text-muted-foreground">
              {assistantLineHeader(live.running, live.maxWorkers, live.queued)}
            </li>
          ) : null}
          {live && rows.length === 0 ? (
            <li className="px-2.5 py-2 text-muted-foreground">
              {t(
                'assistant.live.none',
                'Nothing is running. New work you type here starts by itself.'
              )}
            </li>
          ) : null}
          {groupRowsByInstance(rows).map((group) => (
            <Fragment key={group.instance ?? 'none'}>
              {group.instance ? (
                <li
                  data-assistant-instance=""
                  className="bg-muted/30 px-2.5 py-0.5 text-[11px] text-muted-foreground"
                >
                  {group.instance}
                </li>
              ) : null}
              {group.rows.map((row) => (
                <LiveRow
                  key={row.id}
                  row={row}
                  now={now}
                  onTarget={() => insertNativeChatComposerDraftText(scope, assistantRowTarget(row))}
                  onUndo={() => void undo(row)}
                  onDecide={(decision) => void decide(row, decision)}
                  onAnswer={(option) =>
                    void act({ operation: 'answer', item: row.itemUid, text: option, option })
                  }
                />
              ))}
            </Fragment>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

function LiveRow({
  row,
  now,
  onTarget,
  onUndo,
  onDecide,
  onAnswer
}: {
  row: AssistantLiveRow
  now: number
  onTarget: () => void
  onUndo: () => void
  onDecide: (decision: 'allow' | 'deny') => void
  onAnswer: (option: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const age = assistantRowAge(row, now)
  const attention = row.state === 'stuck' || row.state === 'needs_you' || row.state === 'stopped'
  return (
    <li
      data-state={row.state}
      className={cn(
        'grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 px-2.5 py-1.5',
        attention && 'bg-muted/50'
      )}
    >
      <button
        type="button"
        onClick={onTarget}
        className="min-w-0 text-left"
        title={t('assistant.live.reply', 'Write to this work')}
      >
        <span className="block truncate font-medium">
          {row.title}
          {row.bot ? <span className="font-normal text-muted-foreground"> · {row.bot}</span> : null}
        </span>
        <span className="block truncate text-muted-foreground">
          {[row.who, row.step].filter(Boolean).join(' · ')}
        </span>
      </button>
      <span className="text-right text-muted-foreground">{age}</span>
      <div className="col-span-2 flex flex-wrap items-center gap-1.5">
        <span className={cn(attention && 'font-bold')}>
          <span aria-hidden>{ASSISTANT_STATE_MARK[row.state]}</span>{' '}
          {t(`assistant.state.${row.state}`, ASSISTANT_STATE_WORDS[row.state])}
          {row.pr ? t('assistant.live.pr', ' · PR #{{number}}', { number: row.pr.number }) : ''}
        </span>
        {row.ask?.options.slice(0, 4).map((option) => (
          <Button
            key={option}
            type="button"
            size="responsive-sm"
            className="max-sm:min-h-10"
            variant="outline"
            onClick={() => onAnswer(option)}
          >
            {option}
          </Button>
        ))}
        {row.hold ? (
          <>
            <Button
              type="button"
              size="responsive-sm"
              className="max-sm:min-h-10"
              variant="outline"
              onClick={() => onDecide('allow')}
            >
              {t('assistant.hold.yes', 'Yes, do it')}
            </Button>
            <Button
              type="button"
              size="responsive-sm"
              className="max-sm:min-h-10"
              variant="outline"
              onClick={() => onDecide('deny')}
            >
              {t('assistant.hold.no', 'No')}
            </Button>
          </>
        ) : null}
        {row.canUndo ? (
          <Button
            type="button"
            size="responsive-sm"
            className="max-sm:min-h-10"
            variant="ghost"
            onClick={onUndo}
          >
            {t('assistant.live.undo', 'Undo')}
          </Button>
        ) : null}
      </div>
    </li>
  )
}
