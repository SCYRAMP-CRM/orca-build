import { useState } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  OPEN_CRM_CONNECTION_EVENT,
  localEntryExpected,
  useLocalEntryProfile,
  signOutOfLocalEntry
} from '@/web/direct-entry/local-entry-profile'
import { useCrmBrowserProfile, type CrmBrowserProfile } from '@/web/routes/crm-profile-store'
import { InstallAppMenuItem } from '@/web/install/WebAppInstall'

export function CrmAvatar({
  profile
}: {
  profile: Pick<CrmBrowserProfile, 'initials' | 'photoUrl'>
}): React.JSX.Element {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null)
  const showPhoto = profile.photoUrl && failedPhoto !== profile.photoUrl
  return (
    <span
      aria-hidden
      className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-worktree-sidebar-accent text-xs font-semibold text-worktree-sidebar-accent-foreground"
    >
      {showPhoto ? (
        <img
          src={profile.photoUrl}
          alt=""
          className="size-full object-cover"
          onError={() => setFailedPhoto(profile.photoUrl ?? null)}
        />
      ) : (
        profile.initials
      )}
    </span>
  )
}

export function CrmAccountView({
  profile,
  compact = false,
  onSignOut
}: {
  profile: Pick<CrmBrowserProfile, 'displayName' | 'initials' | 'photoUrl'>
  compact?: boolean
  /** Given by a host that signs the person in itself: the button then opens a menu with Sign out. */
  onSignOut?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('web.crm.account.signedInAs', 'Signed in as {{name}}', {
    name: profile.displayName
  })
  const avatar = <CrmAvatar profile={profile} />
  const linkClass = compact
    ? 'grid size-10 shrink-0 place-items-center rounded-md text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring'
    : 'flex min-h-12 w-full min-w-0 items-center gap-2 border-t border-worktree-sidebar-border px-3 py-2 text-left text-worktree-sidebar-foreground hover:bg-worktree-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring'
  const content = (
    <>
      {avatar}
      {compact ? null : (
        <span className="min-w-0 truncate text-sm font-medium">{profile.displayName}</span>
      )}
    </>
  )
  const menu = onSignOut ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={label}
          data-crm-account-row=""
          data-compact={compact ? '' : undefined}
          className={linkClass}
        >
          {content}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={compact ? 'right' : 'top'} align="start">
        <DropdownMenuLabel className="max-w-64 truncate">{profile.displayName}</DropdownMenuLabel>
        <DropdownMenuItem
          data-crm-connection-item=""
          onSelect={() => window.dispatchEvent(new Event(OPEN_CRM_CONNECTION_EVENT))}
        >
          {t('web.crm.account.connection', 'CRM connection')}
        </DropdownMenuItem>
        <InstallAppMenuItem />
        <DropdownMenuItem data-crm-sign-out="" onSelect={onSignOut}>
          <LogOut aria-hidden />
          {t('web.crm.account.signOut', 'Sign out')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null
  const link = (
    <a
      href="/orca-session"
      aria-label={label}
      data-crm-account-row=""
      data-compact={compact ? '' : undefined}
      className={
        compact
          ? 'grid size-10 shrink-0 place-items-center rounded-md text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring'
          : 'flex min-h-12 min-w-0 items-center gap-2 border-t border-worktree-sidebar-border px-3 py-2 text-worktree-sidebar-foreground hover:bg-worktree-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring'
      }
    >
      {avatar}
      {compact ? null : (
        <span className="min-w-0 truncate text-sm font-medium">{profile.displayName}</span>
      )}
    </a>
  )
  if (menu) {
    return compact ? (
      <Tooltip>
        <TooltipTrigger asChild>{menu}</TooltipTrigger>
        <TooltipContent side="right" sideOffset={4}>
          {label}
        </TooltipContent>
      </Tooltip>
    ) : (
      menu
    )
  }
  return compact ? (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  ) : (
    link
  )
}

// Before the host says who is signed in, the place is already there (dots), so nothing jumps.
const WAITING = { displayName: '…', initials: '·' }

/** The signed-in person at the left end of the bottom bar: avatar and name, with the menu. Nothing before sign-in. */
export function CrmAccountBar(): React.JSX.Element | null {
  const t = useTranslate()
  const connector = useCrmBrowserProfile()
  const local = useLocalEntryProfile() ?? (localEntryExpected() ? WAITING : null)
  const profile = connector ?? local
  if (!profile) {
    return null
  }
  const label = t('web.crm.account.signedInAs', 'Signed in as {{name}}', {
    name: profile.displayName
  })
  const content = (
    <>
      <CrmAvatar profile={profile} />
      <span className="hidden max-w-40 truncate text-sm font-medium sm:inline">
        {profile.displayName}
      </span>
    </>
  )
  const className = 'shrink-0 gap-2 px-2 sm:px-3'
  if (connector) {
    return (
      <Button asChild variant="web-nav" size="web-nav" className={className}>
        <a href="/orca-session" aria-label={label} data-crm-account-row="">
          {content}
        </a>
      </Button>
    )
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="web-nav"
          size="web-nav"
          aria-label={label}
          data-crm-account-row=""
          className={className}
        >
          {content}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start">
        <DropdownMenuLabel className="max-w-64 truncate">{profile.displayName}</DropdownMenuLabel>
        <DropdownMenuItem
          data-crm-connection-item=""
          onSelect={() => window.dispatchEvent(new Event(OPEN_CRM_CONNECTION_EVENT))}
        >
          {t('web.crm.account.connection', 'CRM connection')}
        </DropdownMenuItem>
        <InstallAppMenuItem />
        <DropdownMenuItem data-crm-sign-out="" onSelect={() => void signOutOfLocalEntry()}>
          <LogOut aria-hidden />
          {t('web.crm.account.signOut', 'Sign out')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
