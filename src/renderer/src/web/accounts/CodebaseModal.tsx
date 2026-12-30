import { useEffect, useState, type CSSProperties } from 'react'
import { useReducedMotion } from './motion'
import {
  DatabaseIcon,
  GitBranchIcon,
  KeyRoundIcon,
  MessageSquareIcon,
  RocketIcon,
  ServerIcon,
  XIcon,
  type LucideIcon
} from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { Button } from './ui/button'
import { useGiftsOn } from './gifts-context'
import { GiveButton } from './GiveDialog'
import { cn } from './class-names'
import { useDockRoom } from './dock'
import { useBackToClose, useRestoreFocus } from './modal-back'
import { inPane, useCodebaseWindowWay } from './codebase-window'
import { EmailLink, Facts, Section, Url } from './modal-parts'
import { CodebaseTabs } from './CodebaseTabs'
import {
  DETAIL_KINDS,
  KIND_WORDS,
  type CodebaseDetail,
  type CodebaseRow,
  type DetailKind
} from '../../../../shared/accounts-tabs/codebase-accounts'
import { dateWords } from '../../../../shared/accounts-tabs/accounts-table'
import {
  firstLatch,
  nextLatch,
  roomTransition,
  staysOpen,
  windowRight
} from '../../../../shared/accounts-tabs/codebase-window'
import { useTranslate } from '@/i18n/use-translate'

// row is chosen and shows everything the copy holds about the codebase: what it is, the .env (only that one exists and how many variables: never its content), the detail rows by kind (GitHub, Deployment,
// Database, Other) with the email account each names (a link to its row on the Email tab), and the platform accounts connected to it (with only that a password is stored). It closes with its cross, Esc,
// a press on the dim margin, or the browser's Back button, keeps the keyboard inside while it is open (Radix traps the focus and gives it back to the row), scrolls inside itself, and has a clear place for the
// chat about this codebase that comes later.
// stays usable beside it. That window is a Radix dialog that is NOT modal (no scrim over the pane, no focus trap, no scroll lock; DialogContent draws the dim margin itself, up to the pane). Settings › Pages ›
// "Codebase window" keeps the earlier way, over everything. Beside or over is decided when the window OPENS and kept until it shuts: Radix gives a modal and a non-modal dialog different parts, so changing it
// while the window is up would throw the whole content away (the tab, the scroll, a half-typed field). Only the right edge follows the pane, with the pane's own easing (useDockRoom). A press in the pane and an
// Esc typed in it do not close the window (the pane yields to an open dialog, so that Esc does nothing until the window is shut); the cross, an Esc elsewhere, a press anywhere else and Back close it as always.
// Nothing here uses or stops Alt+J, Alt+A, Alt+M or Alt+T.

const KIND_ICON: Record<DetailKind, LucideIcon> = {
  github: GitBranchIcon,
  deployment: RocketIcon,
  database: DatabaseIcon,
  other: ServerIcon
}

function DetailRow({ d }: { d: CodebaseDetail }) {
  const t = useTranslate()
  return (
    <li
      data-detail-row
      className={cn(
        'rounded-md border border-hairline-soft bg-surface-card px-3 py-2',
        d.disabled && 'opacity-70'
      )}
    >
      <p className="flex flex-wrap items-center gap-2 text-body-sm font-medium text-ink">
        {d.name}
        {d.disabled && (
          <span className="rounded-pill bg-surface-strong px-2 py-0.5 text-caption font-normal text-body">
            {t('auto.web.accounts.CodebaseModal.7ec4653b77', 'Switched off')}
          </span>
        )}
      </p>
      <div className="mt-1 flex flex-col gap-1 text-body-sm text-body-strong">
        <Url url={d.url} hidden={d.urlHidden} />
        {d.note && <p className="text-body [overflow-wrap:anywhere]">{d.note}</p>}
        {d.noteHidden && (
          <p className="text-caption text-body italic">
            {t(
              'auto.web.accounts.CodebaseModal.6e7e3377a8',
              'The note is not shown: it looked like a secret.'
            )}
          </p>
        )}
        <EmailLink id={d.emailId} address={d.emailAddress} />
      </div>
    </li>
  )
}

export function CodebaseModal({
  codebase,
  onClose,
  onEdit,
  tab
}: {
  codebase: CodebaseRow | null
  onClose: () => void
  onEdit?: () => void
  tab?: string | null
}) {
  const t = useTranslate()
  const open = codebase !== null
  const giftsOn = useGiftsOn()
  useBackToClose(open, onClose)
  const restore = useRestoreFocus(open)
  // Opened at a tab: the Setup section scrolls into view once the window has drawn (the window's own scroll box takes it; a few frames are allowed for the dialog to mount).
  useEffect(() => {
    if (!open || !tab) return
    let frame = 0
    let tries = 0
    const go = () => {
      const el = document.getElementById('cb-setup')
      if (el) el.scrollIntoView({ block: 'start' })
      else if (tries < 30) {
        tries += 1
        frame = requestAnimationFrame(go)
      }
    }
    frame = requestAnimationFrame(go)
    return () => cancelAnimationFrame(frame)
  }, [open, tab])
  const way = useCodebaseWindowWay()
  const { room, easing } = useDockRoom()
  const [latch, setLatch] = useState(() => firstLatch(open, way, room))
  const next = nextLatch(latch, open, way, room)
  if (next !== latch) setLatch(next)
  const beside = next.beside
  const right = windowRight(beside, room)
  // The pane's own slide is not eased under the reduced-motion setting (overlay.css), so neither is the window's edge.
  const reduce = useReducedMotion()
  const slide = reduce ? undefined : roomTransition(easing)
  // Keep the last codebase on screen while the modal leaves (it fades out), so it does not go blank first.
  const [last, setLast] = useState<CodebaseRow | null>(codebase)
  if (codebase && codebase !== last) setLast(codebase)
  const c = codebase ?? last

  const byKind = new Map<DetailKind, CodebaseDetail[]>()
  for (const d of c?.details ?? [])
    byKind.set(d.kind ?? 'other', [...(byKind.get(d.kind ?? 'other') ?? []), d])

  return (
    <Dialog open={open} modal={!beside} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={restore.onCloseAutoFocus}
        // The page may move the keyboard after a modal opens by a link (the route settling): that is not a reason to close it. Only a press on the dim margin, Esc, the cross and Back close it.
        onFocusOutside={(e) => e.preventDefault()}
        onPointerDownOutside={(e) =>
          staysOpen(beside, inPane(e.detail.originalEvent.target)) && e.preventDefault()
        }
        onEscapeKeyDown={(e) => staysOpen(beside, inPane(e.target)) && e.preventDefault()}
        aria-describedby="codebase-modal-about"
        data-codebase-modal
        data-codebase-beside={beside ? '' : undefined}
        // Beside the pane the window and its dim margin stop short of it by the pane's room (the variable below, and the scrim's own right edge), easing as the pane does; otherwise nothing is set and the window is as it always was.
        style={
          beside
            ? ({ '--codebase-room': `${right}px`, transition: slide } as CSSProperties)
            : undefined
        }
        overlayStyle={beside ? { right, transition: slide } : undefined}
        // A modal over the whole page: all of it on a phone; a dimmed margin round it on anything wider (beside the pane: up to the pane, sm:right-...). The grid of the shared dialog becomes a column that scrolls inside.
        className="inset-0 m-0 flex h-auto w-auto max-w-none flex-col gap-0 rounded-none border-0 p-0 sm:inset-4 sm:right-[calc(1rem+var(--codebase-room,0px))] sm:rounded-xl sm:border"
      >
        {c && (
          <>
            <header className="flex shrink-0 items-start gap-3 border-b border-hairline px-4 py-3 sm:px-6">
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-title-md text-ink [overflow-wrap:anywhere]">
                  {c.name}
                </DialogTitle>
                <DialogDescription
                  id="codebase-modal-about"
                  className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1"
                >
                  <span
                    className={cn(
                      'rounded-pill px-2 py-0.5 text-caption',
                      c.retired
                        ? 'bg-surface-strong text-body'
                        : 'bg-surface-strong text-body-strong'
                    )}
                  >
                    {c.retired
                      ? t('auto.web.accounts.CodebaseModal.6e24f8af3c', 'Retired')
                      : t('auto.web.accounts.CodebaseModal.176e615d16', 'Live')}
                  </span>
                  {c.stack && <span>{c.stack}</span>}
                  <span>
                    {t('auto.web.accounts.CodebaseModal.cc43472b6a', 'Updated')}
                    {dateWords(c.updatedAt)}
                  </span>
                </DialogDescription>
              </div>
              {giftsOn && <GiveButton codebaseId={c.id} codebaseName={c.name} />}
              {onEdit && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-label={t('auto.web.accounts.CodebaseModal.a221ba5767', 'Edit this codebase')}
                  onClick={onEdit}
                >
                  {t('auto.web.accounts.CodebaseModal.336cc8ae03', 'Edit')}
                </Button>
              )}
              <DialogClose asChild>
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label={t('auto.web.accounts.CodebaseModal.4cf16b4f42', 'Close the codebase')}
                  data-modal-close
                >
                  <XIcon />
                </Button>
              </DialogClose>
            </header>

            <div
              data-modal-scroll
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6"
            >
              <div className="mx-auto flex max-w-[960px] flex-col gap-5">
                <Section
                  id="cb-about"
                  title={t('auto.web.accounts.CodebaseModal.e360f71543', 'About')}
                  icon={GitBranchIcon}
                >
                  <Facts
                    rows={[
                      ['Repository', <Url key="r" url={c.repoUrl} hidden={c.repoHidden} />],
                      ['Local folder', c.localPath ?? '—'],
                      ['Stack', c.stack ?? '—'],
                      ['Owner', c.owner ?? 'Nobody yet'],
                      [
                        'Products / services',
                        c.services.length ? c.services.join(', ') : 'Shared tooling'
                      ],
                      [
                        'What it is for',
                        c.noteHidden ? (
                          <span key="n" className="text-body italic">
                            {t(
                              'auto.web.accounts.CodebaseModal.db81f06af4',
                              'Not shown: it looked like a secret.'
                            )}
                          </span>
                        ) : (
                          (c.note ?? '—')
                        )
                      ],
                      [
                        '.env file',
                        c.hasEnv
                          ? `There is one on the CRM's record${c.envCount ? ` (${c.envCount} variable${c.envCount === 1 ? '' : 's'})` : ''}. Its content is never copied or shown.`
                          : "None on the CRM's record."
                      ]
                    ]}
                  />
                </Section>

                <Section
                  id="cb-setup"
                  title={t('auto.web.accounts.CodebaseModal.cd853a57b1', 'Setup')}
                  icon={ServerIcon}
                >
                  <CodebaseTabs key={`${c.id}:${tab ?? ''}`} codebaseId={c.id} initialTab={tab} />
                </Section>

                {DETAIL_KINDS.map((kind) => {
                  const rows = byKind.get(kind) ?? []
                  if (rows.length === 0) return null
                  const Icon = KIND_ICON[kind]
                  return (
                    <Section key={kind} id={`cb-kind-${kind}`} title={KIND_WORDS[kind]} icon={Icon}>
                      <ul className="flex flex-col gap-2">
                        {rows.map((d) => (
                          <DetailRow key={d.id} d={d} />
                        ))}
                      </ul>
                    </Section>
                  )
                })}
                {c.details.length === 0 && (
                  <Section
                    id="cb-kind-none"
                    title={t('auto.web.accounts.CodebaseModal.d7abafbacd', 'Detail rows')}
                    icon={ServerIcon}
                  >
                    <p className="text-body-sm text-body">
                      {t(
                        'auto.web.accounts.CodebaseModal.974a826719',
                        'The CRM has no detail rows (repositories, deployments, database) for this codebase.'
                      )}
                    </p>
                  </Section>
                )}

                <Section
                  id="cb-platforms"
                  title={t('auto.web.accounts.CodebaseModal.ccf151566c', 'Platform accounts')}
                  icon={KeyRoundIcon}
                >
                  {c.platforms.length === 0 ? (
                    <p className="text-body-sm text-body">
                      {t(
                        'auto.web.accounts.CodebaseModal.4f7b3b5fb4',
                        "No platform account is connected to this codebase on the CRM's Code › Accounts page."
                      )}
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {c.platforms.map((p) => (
                        <li
                          key={p.id}
                          data-platform-row
                          className={cn(
                            'rounded-md border border-hairline-soft bg-surface-card px-3 py-2',
                            p.disabled && 'opacity-70'
                          )}
                        >
                          <p className="flex flex-wrap items-center gap-2 text-body-sm font-medium text-ink">
                            <span className="capitalize">{p.platform}</span>
                            {p.accountType && (
                              <span className="rounded-pill bg-surface-strong px-2 py-0.5 text-caption font-normal text-body">
                                {p.accountType}
                              </span>
                            )}
                            {p.parts.length > 0 && (
                              <span className="rounded-pill bg-surface-strong px-2 py-0.5 text-caption font-normal text-body">
                                {p.parts.map((x) => x.toUpperCase()).join(' + ')}
                              </span>
                            )}
                            {p.disabled && (
                              <span className="rounded-pill bg-surface-strong px-2 py-0.5 text-caption font-normal text-body">
                                {t('auto.web.accounts.CodebaseModal.7ec4653b77', 'Switched off')}
                              </span>
                            )}
                          </p>
                          <div className="mt-1 flex flex-col gap-1 text-body-sm text-body-strong">
                            {p.name && <p>{p.name}</p>}
                            <EmailLink id={p.emailId} address={p.signInEmail} />
                            {p.phone && <p className="text-body">{p.phone}</p>}
                            {p.hasPassword && (
                              <p className="inline-flex items-center gap-1.5 text-caption text-body">
                                <KeyRoundIcon aria-hidden className="size-3.5 shrink-0" />
                                {t(
                                  'auto.web.accounts.CodebaseModal.6dd82a59c1',
                                  'Password stored (not shown, not copied)'
                                )}
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                {/* The place for the chat about this codebase, which comes later. */}
                <Section
                  id="cb-chat"
                  title={t(
                    'auto.web.accounts.CodebaseModal.e37bfcf986',
                    'Chat about this codebase'
                  )}
                  icon={MessageSquareIcon}
                >
                  <div
                    data-codebase-chat-slot
                    className="rounded-md border border-dashed border-hairline-control px-3 py-4 text-body-sm text-body"
                  >
                    {t(
                      'auto.web.accounts.CodebaseModal.770894e541',
                      'Coming later: a chat here with an agent that knows this codebase. Nothing to set up yet.'
                    )}
                  </div>
                </Section>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
