import { useState } from 'react'
import { Link } from './nav'
import {
  FileTextIcon,
  GitBranchIcon,
  KeyRoundIcon,
  MailIcon,
  MessageSquareIcon,
  PhoneIcon,
  XIcon
} from 'lucide-react'
import { IdCardIcon } from './icons'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { Button } from './ui/button'
import { cn } from './class-names'
import { dateWords } from '../../../../shared/accounts-tabs/accounts-table'
import {
  PART_LABEL,
  type PlatformAccountRow
} from '../../../../shared/accounts-tabs/platform-accounts'
import { PASSWORD_STATE_WORDS } from '../../../../shared/accounts-tabs/platform-password'
import { humanOnly, onHuman } from './human-guard'
import { PlatformPasswordReveal } from './PlatformPassword'
import { useBackToClose, useRestoreFocus } from './modal-back'
import { EmailLink, Facts, Section } from './modal-parts'

export function PlatformModal({
  account,
  onClose,
  onEdit
}: {
  account: PlatformAccountRow | null
  onClose: () => void
  onEdit?: () => void
}) {
  const open = account !== null
  useBackToClose(open, onClose)
  const restore = useRestoreFocus(open)
  // Keep the last account on screen while the modal leaves (it fades out), so it does not go blank first.
  const [last, setLast] = useState<PlatformAccountRow | null>(account)
  if (account && account !== last) setLast(account)
  const a = account ?? last

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={restore.onCloseAutoFocus}
        // The page may move the keyboard after a modal opens by a link (the route settling): that is not a reason to close it. Only a press on the dim margin, Esc, the cross and Back close it.
        onFocusOutside={(e) => e.preventDefault()}
        aria-describedby="platform-modal-about"
        data-platform-modal
        className="inset-0 m-0 flex h-auto w-auto max-w-none flex-col gap-0 rounded-none border-0 p-0 sm:inset-4 sm:rounded-xl sm:border"
      >
        {a && (
          <>
            <header className="flex shrink-0 items-start gap-3 border-b border-hairline px-4 py-3 sm:px-6">
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-title-md text-ink [overflow-wrap:anywhere]">
                  {a.platformName}
                  {a.name ? ` · ${a.name}` : ''}
                </DialogTitle>
                <DialogDescription
                  id="platform-modal-about"
                  className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1"
                >
                  <span className="rounded-pill bg-surface-strong px-2 py-0.5 text-caption text-body-strong">
                    {a.disabled ? 'Disabled' : 'Active'}
                  </span>
                  {a.accountType && (
                    <span>
                      {a.accountType}
                      {a.accountTypeDisabled ? ' (disabled)' : ''}
                    </span>
                  )}
                  <span>Updated {dateWords(a.updatedAt)}</span>
                </DialogDescription>
              </div>
              {onEdit && (
                <Button
                  {...humanOnly}
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-label="Edit this account"
                  onClick={onHuman(onEdit)}
                >
                  Edit
                </Button>
              )}
              <DialogClose asChild>
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label="Close the account"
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
                <Section id="pl-about" title="The account" icon={IdCardIcon}>
                  <Facts
                    rows={[
                      ['Platform', a.platformName],
                      [
                        'Type',
                        a.accountType
                          ? `${a.accountType}${a.accountTypeDisabled ? ' (disabled)' : ''}`
                          : 'No type'
                      ],
                      ['Name', a.name ?? '—'],
                      ['Status', a.disabled ? 'Disabled' : 'Active'],
                      ['Password', PASSWORD_STATE_WORDS[a.passwordState]]
                    ]}
                  />
                </Section>

                <Section id="pl-description" title="Description" icon={FileTextIcon}>
                  {a.descriptionHidden ? (
                    <p data-description className="text-body-sm text-body italic">
                      Not shown: it looked like a password or a key.
                    </p>
                  ) : a.description ? (
                    <p
                      data-description
                      className="text-body-sm whitespace-pre-wrap text-body-strong [overflow-wrap:anywhere]"
                    >
                      {a.description}
                    </p>
                  ) : (
                    <p data-description className="text-body-sm text-body">
                      No description.
                    </p>
                  )}
                </Section>

                <Section id="pl-email" title="Signs in with" icon={MailIcon}>
                  {a.signInEmail ? (
                    <div className="flex flex-col gap-1.5 text-body-sm text-body-strong">
                      <EmailLink id={a.emailId} address={a.signInEmail} />
                      {!a.inEmails && (
                        <p className="text-caption text-body">Not in the CRM's Emails directory.</p>
                      )}
                      {a.inEmails && !a.emailId && (
                        <p className="text-caption text-body">
                          Its row is not in the Email tab's copy yet.
                        </p>
                      )}
                      {a.emailDisabled && (
                        <p className="text-caption text-body">Disabled in Emails.</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-body-sm text-body">No email recorded.</p>
                  )}
                </Section>

                <Section id="pl-phone" title="Phone" icon={PhoneIcon}>
                  {a.phone ? (
                    <div className="flex flex-col gap-1 text-body-sm text-body-strong">
                      <p className="[overflow-wrap:anywhere]">{a.phone}</p>
                      {a.contactName && <p className="text-body">{a.contactName}</p>}
                      {!a.contactLinked && (
                        <p className="text-caption text-body">
                          Not linked to a contact on the CRM.
                        </p>
                      )}
                      {a.contactDisabled && (
                        <p className="text-caption text-body">Contact disabled.</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-body-sm text-body">No phone recorded.</p>
                  )}
                </Section>

                <Section id="pl-codebases" title="Codebases" icon={GitBranchIcon}>
                  {a.codebases.length === 0 ? (
                    <p className="text-body-sm text-body">
                      No codebase is recorded against this account.
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {a.codebases.map((c) => (
                        <li
                          key={c.name}
                          data-codebase-link
                          className={cn(
                            'flex flex-wrap items-center gap-2 rounded-md border border-hairline-soft bg-surface-card px-3 py-2 text-body-sm'
                          )}
                        >
                          {c.codebaseId ? (
                            <Link
                              to={`/accounts?tab=codebases&open=${encodeURIComponent(c.codebaseId)}`}
                              className="inline-flex items-center font-medium text-ink underline underline-offset-2 [overflow-wrap:anywhere] pointer-coarse:min-h-11"
                            >
                              {c.name}
                              <span className="sr-only"> (shows it on the Codebases tab)</span>
                            </Link>
                          ) : (
                            <span className="font-medium text-ink [overflow-wrap:anywhere]">
                              {c.name}
                            </span>
                          )}
                          {c.parts.map((p) => (
                            <span
                              key={p}
                              className="rounded-pill bg-surface-strong px-2 py-0.5 text-caption text-body-strong"
                            >
                              {PART_LABEL[p]}
                            </span>
                          ))}
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section id="pl-password" title="Password" icon={KeyRoundIcon}>
                  <p data-password-marker className="text-body-sm text-body">
                    {PASSWORD_STATE_WORDS[a.passwordState]}
                    {a.passwordState === 'crm-only' &&
                      '. The CRM holds one for this account; this app does not. Open Edit and type it to keep it here.'}
                    {a.passwordState === 'disabled' &&
                      '. Open Edit and press Enable password to use it again.'}
                    {a.passwordState === 'stored' &&
                      a.passwordChangedAt &&
                      ` (last changed ${dateWords(a.passwordChangedAt)})`}
                  </p>
                  {a.passwordState === 'stored' && (
                    <div className="mt-2">
                      <PlatformPasswordReveal id={a.id} name={a.name ?? a.platformName} />
                    </div>
                  )}
                </Section>

                {/* The place for a chat about this account, if it is ever wanted (as for a codebase). */}
                <Section id="pl-chat" title="Chat about this account" icon={MessageSquareIcon}>
                  <div
                    data-account-chat-slot
                    className="rounded-md border border-dashed border-hairline-control px-3 py-4 text-body-sm text-body"
                  >
                    Coming later. Nothing to set up yet.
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
