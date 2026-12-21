import { Suspense, useCallback, useEffect, useState } from 'react'
import './web-route-shell.css'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useAndroidWebView, openAndroidCrm } from '@/lib/phone-layout/android-web-view'
import { WebViewActions } from './WebViewActions'
import { WebBuildButton } from './WebBuildButton'
import { useWebOpenChatMemory } from './web-open-chat-memory'
import { useNotesShortcut } from './web-notes-shortcut'
import { WebHome } from './WebHome'
import { WebRouteSearch } from './WebRouteSearch'
import { useWebRoute } from './use-web-route'
import { WebAccessPending, goToAgentsPage } from './WebAccessGate'
import {
  usePairedIdentity,
  useWebAccess,
  webAccessAllowsOrca,
  webAccessIsRestricted
} from './web-access'
import type { WebRoute } from './web-route'

const WebChatNames = lazyWithRetry(() => import('./WebChatNames'))
const WebAgents = lazyWithRetry(() => import('./WebAgents'))
const WebNotes = lazyWithRetry(() => import('./WebNotes').then((m) => ({ default: m.WebNotes })))

export function WebRouteShell({ orca }: { orca: React.ReactNode }): React.JSX.Element {
  const t = useTranslate()
  const { route: requestedRoute, navigate: navigateTo } = useWebRoute()
  // What the server said this device may do. A paired device gets the privileged shell (Build update, Notes, CRM,
  // Home, All chats, the Orca screen, every link and shortcut to them) only once `agents.access.get` has explicitly
  // said so; until then, and on every way it can end (member, revoked, not set up, denied, error, malformed), it gets
  // Agents alone. Not yet paired = nothing host-bound exists to protect, so the pairing screen is left as it is.
  const identity = usePairedIdentity()
  const paired = identity !== ''
  const access = useWebAccess(paired, identity)
  const privileged = !paired || webAccessAllowsOrca(access)
  const restricted = webAccessIsRestricted(access)
  useWebOpenChatMemory(paired && privileged ? identity : '')
  const route: WebRoute = privileged ? requestedRoute : 'agents'
  const showAgents = requestedRoute === 'agents' || restricted
  const navigate = useCallback(
    (next: WebRoute): void => {
      // Stale or scripted navigation to a privileged page is refused here, not just hidden.
      if (privileged || next === 'agents') {
        navigateTo(next)
      }
    },
    [privileged, navigateTo]
  )
  useEffect(() => {
    if (restricted && requestedRoute !== 'agents') {
      goToAgentsPage()
    }
  }, [restricted, requestedRoute])
  const embedded = useAndroidWebView()
  // Alt+N opens the CRM notes (a native screen).
  const { open: notesOpen, setOpen: setNotesOpen } = useNotesShortcut()
  useEffect(() => {
    if (!privileged) {
      setNotesOpen(false)
    }
  }, [privileged, setNotesOpen])
  // Going to the Agents page from the Orca screen and Back must return to the same conversation, draft and panes:
  // the Orca screen stays mounted (hidden) while Agents shows, and only then. Any other page, a device that may
  // only use Agents, and a cold load of the Agents page mount no Orca screen, as before.
  const [orcaShown, setOrcaShown] = useState(false)
  useEffect(() => {
    if (route === 'orca') {
      setOrcaShown(true)
    } else if (route !== 'agents') {
      setOrcaShown(false)
    }
  }, [route])
  const keepOrcaBehindAgents = privileged && route === 'agents' && orcaShown
  return (
    <TooltipProvider>
      <div className="flex h-full w-full flex-col">
        <main
          data-web-route-main=""
          className="relative min-h-0 flex-1 overflow-y-auto scrollbar-sleek"
        >
          {privileged && (route === 'orca' || keepOrcaBehindAgents) ? (
            <div
              data-web-view-chat=""
              className="h-full min-w-0"
              hidden={route === 'agents'}
              inert={route === 'agents'}
            >
              {orca}
            </div>
          ) : null}
          {showAgents ? (
            <Suspense fallback={null}>
              <WebAgents navigate={navigate} />
            </Suspense>
          ) : !privileged ? (
            <WebAccessPending access={access} />
          ) : route === 'chats' ? (
            <Suspense fallback={null}>
              <WebChatNames />
            </Suspense>
          ) : route === 'home' ? (
            <WebHome />
          ) : null}
        </main>
        <nav
          aria-label={t('web.routes.navLabel', 'Main')}
          className="relative shrink-0 border-t border-border bg-shell-frame pb-[env(safe-area-inset-bottom)]"
        >
          <div
            data-web-view-bar={embedded ? '' : undefined}
            className="flex h-16 items-center gap-3 px-3 sm:h-14"
          >
            <WebRouteSearch
              route={route}
              onNavigate={navigate}
              onOpenNotes={() => privileged && setNotesOpen(true)}
              agentsOnly={!privileged}
            />
            {embedded && privileged ? (
              <WebViewActions
                onNotes={() => setNotesOpen(true)}
                onCrm={embedded === 'actions' ? openAndroidCrm : undefined}
              />
            ) : null}
            {paired && privileged ? <WebBuildButton /> : null}
          </div>
        </nav>
        {privileged && notesOpen ? (
          <Suspense fallback={null}>
            <WebNotes onClose={() => setNotesOpen(false)} />
          </Suspense>
        ) : null}
      </div>
    </TooltipProvider>
  )
}
