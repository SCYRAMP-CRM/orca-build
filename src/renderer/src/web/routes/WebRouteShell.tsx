import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import './web-route-shell.css'
import { applyDocumentTheme } from '@/app-shell/appearance/document-theme'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { DriveSettingsPane } from '@/components/settings/DriveSettingsPane'
import { Button } from '@/components/ui/button'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { CrmAccountBar } from '@/components/sidebar/chrome/CrmAccountRow'
import { useNotesShortcut } from './web-notes-shortcut'
import { ENTRY_SIGNED_IN_EVENT, peekReturnTo } from '../direct-entry/local-entry-profile'
import { useNotesPrefetch } from './notes-prefetch'
import { useAndroidWebView, openAndroidCrm } from '@/lib/phone-layout/android-web-view'
import { WebViewActions } from './WebViewActions'
import { WebBuildButton } from './WebBuildButton'
import { useWebOpenChatMemory } from './web-open-chat-memory'
import { SamCrmApp, type SamCrmGoTo } from './SamCrmApp'
import {
  SAM_CRM_ADDRESS_EVENT,
  SAM_CRM_GOALS_PATH,
  samCrmEnabled,
  samCrmGoalsAddress,
  samCrmUndecided,
  samCrmUrl
} from './sam-crm-route'
import { useSamCrmAddress } from './use-sam-crm-address'
import { WebGoalsButton } from './WebGoalsButton'
import { WebKnowledgeButton } from './WebKnowledgeButton'
import { WebCrmSignIn } from '../direct-entry/WebCrmSignIn'
import { useLocalEntryCrmScreens, useLocalEntryProfile } from '../direct-entry/local-entry-profile'
import { whatsappEnabled } from './whatsapp-route'
import { WebCrm, isCrmToolsSection } from './WebCrm'
import { WebHome } from './WebHome'
import { WebRouteSearch } from './WebRouteSearch'
import { LayoutButton } from '@/components/layout-page/LayoutButton'
import { usePhoneLayout } from '@/lib/phone-layout/phone-layout'
import { useWebRoute } from './use-web-route'
import { WebAccessPending, goToAgentsPage } from './WebAccessGate'
import {
  usePairedIdentity,
  useWebAccess,
  webAccessAllowsOrca,
  webAccessIsRestricted
} from './web-access'
import { crmBrowserGateEnabled } from './crm-profile-store'
import { matchesWebDevDestination, type WebRoute } from './web-route'

const WebFeaturePage = lazyWithRetry(() => import('./WebFeaturePage'))
const WebWhatsApp = lazyWithRetry(() => import('./WebWhatsApp'))
const WebAgents = lazyWithRetry(() => import('./WebAgents'))
const WebFiles = lazyWithRetry(() => import('./WebFiles'))
const WebAccounts = lazyWithRetry(() => import('./WebAccounts'))
const WebKnowledge = lazyWithRetry(() => import('./WebKnowledge'))
const WebNotes = lazyWithRetry(() => import('./WebNotes').then((m) => ({ default: m.WebNotes })))

export function WebRouteShell({ orca }: { orca: React.ReactNode }): React.JSX.Element {
  const t = useTranslate()
  // Re-draws when the host says whether it serves the CRM screens (Orca Build's localhost sign-in).
  useLocalEntryProfile()
  const { route: requestedRoute, navigate: navigateTo } = useWebRoute()
  // What the server said this device may do. A paired device gets the privileged shell (Build update, Notes, CRM,
  // Home, the Orca screen, every link and shortcut to them) only once `agents.access.get` has explicitly
  // said so; until then, and on every way it can end (member, revoked, not set up, denied, error, malformed), it gets
  // Agents alone. Not yet paired = nothing host-bound exists to protect, so the pairing screen is left as it is.
  const identity = usePairedIdentity()
  const paired = identity !== ''
  const access = useWebAccess(paired, identity)
  const privileged = !paired || webAccessAllowsOrca(access)
  const restricted = webAccessIsRestricted(access)
  useWebOpenChatMemory(paired && privileged ? identity : '')
  // Where WhatsApp does not run (Build), its address opens Orca.
  const hostedRoute: WebRoute =
    requestedRoute === 'whatsapp' && !whatsappEnabled() ? 'orca' : requestedRoute
  const route: WebRoute = privileged ? hostedRoute : 'agents'
  const showAgents = requestedRoute === 'agents' || restricted
  const navigate = useCallback(
    (next: WebRoute, url?: string): void => {
      // Stale or scripted navigation to a privileged page is refused here, not just hidden.
      if (privileged || next === 'agents') {
        navigateTo(next, url)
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
  const phoneLayout = usePhoneLayout()
  // Alt+N opens the CRM notes (a native screen); the CRM tools page opens only from its own button.
  const { open: notesOpen, setOpen: setNotesOpen } = useNotesShortcut()
  useNotesPrefetch(privileged)
  const [crmToolsOpen, setCrmToolsOpen] = useState(false)
  // The sign-in had ended while Notes was open: after the new sign-in the person lands in Notes again.
  useEffect(() => {
    const restore = (): void => {
      if (privileged && peekReturnTo()?.notes) {
        setNotesOpen(true)
      }
    }
    restore()
    window.addEventListener(ENTRY_SIGNED_IN_EVENT, restore)
    return () => window.removeEventListener(ENTRY_SIGNED_IN_EVENT, restore)
  }, [privileged, setNotesOpen])
  useEffect(() => {
    if (!privileged) {
      setNotesOpen(false)
      setCrmToolsOpen(false)
    }
  }, [privileged, setNotesOpen])
  const crmTools = useRef<HTMLDivElement>(null)
  // Redrawn when the CRM screens move to another page, so the Goals button knows whether Goals is open.
  const search = useSamCrmAddress()
  const query = new URLSearchParams(search)
  // Redraws when the host says whether it serves the CRM screens (and whether this browser may use them).
  const crmScreensState = useLocalEntryCrmScreens()
  const showSamCrm = route === 'crm' && samCrmEnabled() && !isCrmToolsSection(query.get('section'))
  // The host serves the CRM screens but this browser has no CRM sign-in: never the old CRM page, the sign-in.
  const crmNeedsSignIn =
    route === 'crm' && crmScreensState === 'sign-in' && !isCrmToolsSection(query.get('section'))
  const [keepChat, setKeepChat] = useState(false)
  useEffect(() => {
    if (route !== 'crm') {
      setKeepChat(false)
    }
  }, [route])
  const [goTo, setGoTo] = useState<SamCrmGoTo | null>(null)
  const showDrive =
    route === 'orca' && crmBrowserGateEnabled() && matchesWebDevDestination(query, 'drive')
  function leaveSamCrm(): void {
    if (keepChat) {
      window.history.back()
    } else {
      navigate('orca')
    }
  }
  function openSamCrm(): void {
    if (showSamCrm) {
      leaveSamCrm()
      return
    }
    setKeepChat(route === 'orca' && !showDrive)
    navigate('crm')
  }
  // The host serves the CRM screens (Dev's connector, or Build with the screens on and a sign-in at hand or still to do).
  const crmScreensAvailable =
    samCrmEnabled() || (crmScreensState === 'sign-in' && embedded !== 'actions')
  const goalsOpen = (showSamCrm || crmNeedsSignIn) && samCrmGoalsAddress(search)
  function openGoals(): void {
    if (goalsOpen) {
      leaveSamCrm()
      return
    }
    const url = samCrmUrl(window.location.pathname, SAM_CRM_GOALS_PATH)
    if (showSamCrm) {
      // Open on another page already: the frame moves to Goals, and Back or a second press still leaves the CRM.
      setGoTo((last) => ({ path: SAM_CRM_GOALS_PATH, id: (last?.id ?? 0) + 1 }))
    } else if (route === 'crm') {
      // The sign-in card (or a page still being decided): the same page, with Goals as where it goes next.
      window.history.replaceState(window.history.state, '', url)
      window.dispatchEvent(new Event(SAM_CRM_ADDRESS_EVENT))
    } else {
      setKeepChat(route === 'orca' && !showDrive)
      navigate('crm', url)
    }
  }
  // The chat stays mounted (hidden) behind the CRM screens, so Back returns to the same draft. Not behind the sign-in
  // card: a host that asks for it has no chat to show before it (its Orca screen is that card).
  const coverChat = keepChat && showSamCrm
  const showCrmOverlay = privileged && crmToolsOpen && (route !== 'crm' || showSamCrm)
  const toggleCrmTools = useCallback(() => {
    setCrmToolsOpen((open) => !open)
  }, [setCrmToolsOpen])

  // Going to the Agents page from the Orca screen and Back must return to the same conversation, draft and panes:
  // the Orca screen stays mounted (hidden) while Agents shows, and only then. Knowledge does the same. Any other page,
  // a device that may only use Agents, and a cold load of the Agents page mount no Orca screen, as before.
  const coversOrca = route === 'agents' || route === 'knowledge'
  const [orcaShown, setOrcaShown] = useState(false)
  useEffect(() => {
    if (route === 'orca') {
      setOrcaShown(true)
    } else if (!coversOrca) {
      setOrcaShown(false)
    }
  }, [route, coversOrca])
  const keepOrcaBehind = privileged && coversOrca && orcaShown
  const mountOrca = privileged && ((route === 'orca' && !showDrive) || keepOrcaBehind || coverChat)

  useEffect(() => {
    if (!document.documentElement.matches('.dark, .light')) {
      applyDocumentTheme('system', { disableTransitions: false })
    }
  }, [])

  useEffect(() => {
    if (!showCrmOverlay) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setCrmToolsOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [showCrmOverlay])

  useLayoutEffect(() => {
    if (!showCrmOverlay) {
      return
    }
    const previous = document.activeElement
    crmTools.current?.focus()
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus()
      }
    }
  }, [showCrmOverlay])

  const crmPage = showSamCrm ? (
    <SamCrmApp toggleTools={toggleCrmTools} goTo={goTo} />
  ) : crmNeedsSignIn ? (
    <WebCrmSignIn onSignedIn={() => undefined} />
  ) : route === 'crm' && samCrmUndecided() ? (
    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
      {t('web.crm.guard.checking', 'Checking CRM sign-in…')}
    </div>
  ) : (
    <WebCrm directRoute onBack={() => navigate('orca')} />
  )

  function page(): React.ReactNode {
    if (showAgents) {
      return (
        <Suspense fallback={null}>
          <WebAgents navigate={navigate} />
        </Suspense>
      )
    }
    if (!privileged) {
      return <WebAccessPending access={access} />
    }
    if (showDrive) {
      return (
        <section className="settings-view-shell mx-auto max-w-2xl space-y-4 px-4 py-6 sm:px-8">
          <Button asChild size="sm" variant="ghost">
            <a href="/orca">{t('web.routes.crmBack', 'Back to Orca')}</a>
          </Button>
          <h1 className="text-2xl font-semibold">{t('settings.drive.title', 'Drive')}</h1>
          <DriveSettingsPane failed={query.get('driveResult') === 'failed'} />
        </section>
      )
    }
    if (coverChat) {
      return <div className="absolute inset-0 z-50 bg-background">{crmPage}</div>
    }
    switch (route) {
      case 'crm':
        return crmPage
      case 'features':
        return (
          <Suspense fallback={null}>
            <WebFeaturePage navigate={navigate} />
          </Suspense>
        )
      case 'whatsapp':
        return (
          <Suspense fallback={null}>
            <WebWhatsApp />
          </Suspense>
        )
      case 'files':
        return (
          <Suspense fallback={null}>
            <WebFiles />
          </Suspense>
        )
      case 'accounts':
        return (
          <Suspense fallback={null}>
            <WebAccounts />
          </Suspense>
        )
      case 'knowledge':
        return (
          <Suspense fallback={null}>
            <WebKnowledge />
          </Suspense>
        )
      case 'home':
        return <WebHome />
      default:
        return null
    }
  }

  return (
    <TooltipProvider>
      <div className="flex h-full w-full flex-col">
        <main
          data-web-route-main=""
          className={
            showSamCrm || route === 'whatsapp' || route === 'knowledge'
              ? 'relative min-h-0 flex-1 overflow-hidden'
              : 'relative min-h-0 flex-1 overflow-y-auto scrollbar-sleek'
          }
        >
          {mountOrca ? (
            <div
              data-web-view-chat=""
              className="h-full min-w-0"
              hidden={coversOrca}
              inert={coversOrca || coverChat}
            >
              {orca}
            </div>
          ) : null}
          {page()}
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
            {/* The Layout window (saved layouts, screens): only on the Orca screen; a phone gets the icon alone. */}
            {route === 'orca' && paired && privileged ? (
              <LayoutButton compact={phoneLayout} />
            ) : null}
            {embedded && privileged ? (
              <WebViewActions
                onNotes={() => setNotesOpen(true)}
                back={showSamCrm}
                onCrm={
                  samCrmEnabled() || (crmScreensState === 'sign-in' && embedded !== 'actions')
                    ? openSamCrm
                    : embedded === 'actions'
                      ? openAndroidCrm
                      : undefined
                }
              />
            ) : null}
            {privileged && crmScreensAvailable ? (
              <WebGoalsButton active={goalsOpen} onPress={openGoals} />
            ) : null}
            {privileged ? (
              <WebKnowledgeButton
                active={route === 'knowledge'}
                onPress={() => navigate(route === 'knowledge' ? 'orca' : 'knowledge')}
              />
            ) : null}
            {showSamCrm ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={toggleCrmTools}
                aria-expanded={showCrmOverlay}
              >
                {t('web.routes.crmTools', 'CRM tools')}
              </Button>
            ) : null}
            {/* Not paired yet (sign-in card, "cannot reach the CRM", the pairing screen): the button is drawn only when
                the server answers the update request, which it does for the owner alone, so a broken sign-in can still
                be repaired by an update. A paired device gets it as before, and only once the server has said it may. */}
            {privileged ? <WebBuildButton quiet={!paired} /> : null}
            {/* Last, at the far right of the bar, after the Build button, whether or not that is drawn. */}
            {privileged ? <CrmAccountBar /> : null}
          </div>
        </nav>
        {showCrmOverlay ? (
          <div
            ref={crmTools}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={t('web.routes.crmOverlay', 'CRM')}
            data-crm-overlay=""
            className="fixed inset-0 z-[1000] overflow-y-auto bg-background scrollbar-sleek"
          >
            <WebCrm onBack={() => setCrmToolsOpen(false)} />
          </div>
        ) : null}
        {privileged && notesOpen ? (
          <Suspense fallback={null}>
            <WebNotes onClose={() => setNotesOpen(false)} />
          </Suspense>
        ) : null}
      </div>
    </TooltipProvider>
  )
}
