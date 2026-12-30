import { lazy, type ComponentType } from 'react'
import { DatabaseIcon, GitBranchIcon, MailIcon, type LucideIcon } from 'lucide-react'
import { IdCardIcon } from './icons'
import { translate } from '@/i18n/i18n'

// The tabs of the Accounts page. ADDING A TAB IS ONE ENTRY in this list: an id (it is the address's ?tab=), the words on the tab, one line under the page title, an icon and the panel
// (loaded the first time the tab is opened, so a tab nobody opens costs nothing). The first entry is the tab the page opens on.

export interface AccountTab {
  id: string
  label: string
  blurb: string
  icon: LucideIcon
  Panel: ComponentType
}

export const ACCOUNT_TABS: readonly AccountTab[] = [
  {
    id: 'email',
    get label() {
      return translate('auto.web.accounts.tabs.9b6e42282b', 'Email')
    },
    blurb:
      'The email accounts, kept in the new Supabase database (never in the CRM): who they are and where they are used. Press Edit on a row to change it or to set its password. A password is locked on the Server: it is never listed here, and only you, signed in, can reveal it, for a few seconds.',
    icon: MailIcon,
    Panel: lazy(() => import('./EmailTab').then((m) => ({ default: m.EmailTab })))
  },
  {
    id: 'accounts',
    get label() {
      return translate('auto.web.accounts.tabs.3c4c189098', 'Accounts')
    },
    blurb:
      'The platform accounts (Vercel, Supabase, GitHub...) as on the CRM Accounts page, kept in the new Supabase database (never in the CRM): which codebases each is connected to, and the email it signs in with. Choose one to see everything about it. Press Edit on an account to change it or to type its password: a password is locked on the Server, never listed here, and only you, signed in, can reveal it, for a few seconds.',
    icon: IdCardIcon,
    Panel: lazy(() => import('./PlatformsTab').then((m) => ({ default: m.PlatformsTab })))
  },
  {
    id: 'codebases',
    get label() {
      return translate('auto.web.accounts.tabs.937e4b94fe', 'Codebases')
    },
    blurb:
      'The codebases, kept in the new Supabase database (never in the CRM): the repositories, deployments and databases of each, and the platform accounts connected to it. Choose one to see everything about it. Its environment variables are kept locked on the Server (Setup, then Env): a value stays hidden until you tap Show.',
    icon: GitBranchIcon,
    Panel: lazy(() => import('./CodebasesTab').then((m) => ({ default: m.CodebasesTab })))
  },
  {
    id: 'databases',
    get label() {
      return translate('auto.web.accounts.tabs.71c1c82a0d', 'Databases')
    },
    blurb:
      'The databases this page uses: the records database, and one more that you can add here. Ping checks each one; nothing is read from either.',
    icon: DatabaseIcon,
    Panel: lazy(() => import('./DatabasesTab').then((m) => ({ default: m.DatabasesTab })))
  }
]
