import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeftIcon, FlaskConicalIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type { AgentsAccess, AgentsAccessReport, AgentsChatTarget, AgentsHost } from './agents-api'
import type { AgentsSelection } from './agents-model'
import {
  AgentsContextProvider,
  useAgentsLocation,
  useFloorsSource,
  type AgentsContextValue
} from './AgentsContext'
import { AgentChatPane } from './AgentChatPane'
import { AgentsHome } from './AgentsHome'
import { AgentsSidebar } from './AgentsSidebar'
import { failureNoticeFor, StateNotice } from './AgentsUi'
import { InstancePanel } from './InstancePanel'
import { NewTemplatePanel } from './NewTemplatePanel'
import { TemplatePanel } from './TemplatePanel'
import { clearChatDrafts } from './agents-chat-model'
import { useAgentsAccess } from './use-agents-access'
import { useAgentsLoad } from './use-agents-data'

/**
 * The Agents page: Agent Templates and Agent Instances on the left, the selected one on the right. The caller's
 * identity and every permission come from the server through `host`; nothing here decides who may do what.
 *
 * The server is asked what this device may do (`agents.access.get`) before anything else is requested. Until it
 * answers, and whenever it refuses, nothing restricted is shown or asked for; no other route is tried.
 */
export function AgentsPage({
  host,
  onAccess
}: {
  host: AgentsHost
  /** Tells the shell what the server said, so its own links follow (members see no host-wide screens). */
  onAccess?: (report: AgentsAccessReport) => void
}): React.JSX.Element {
  const t = useTranslate()
  const { state, recheck } = useAgentsAccess(host)
  const role = state.status === 'allowed' ? state.access.role : null
  const orcaScreen = state.status === 'allowed' ? state.access.orcaScreen : null
  const refusal = state.status === 'refused' ? state.failure : null
  useEffect(() => {
    if (role !== null && orcaScreen !== null) {
      onAccess?.({ status: 'allowed', role, orcaScreen })
    } else if (refusal) {
      onAccess?.({ status: 'refused', failure: refusal })
    }
  }, [role, orcaScreen, refusal, onAccess])

  // Access ended (refused or revoked): what was read in this browser for it is cleared.
  const refused = state.status === 'refused'
  useEffect(() => {
    if (refused) {
      clearChatDrafts()
    }
  }, [refused])

  if (state.status === 'checking') {
    return <StateNotice kind="loading" />
  }
  if (state.status !== 'allowed') {
    return (
      <div className="mx-auto max-w-lg p-6" data-agents-blocked={state.status}>
        {state.status === 'error' ? (
          <StateNotice
            kind="error"
            title={t('agents.access.checkFailed', 'Could not check what this device may open.')}
            onRetry={recheck}
          />
        ) : (
          failureNoticeFor(state.failure, undefined, t)
        )}
      </div>
    )
  }
  return <AgentsPageBody host={host} access={state.access} recheckAccess={recheck} />
}

function AgentsPageBody({
  host,
  access,
  recheckAccess
}: {
  host: AgentsHost
  access: AgentsAccess
  recheckAccess: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const who = useAgentsLoad(() => host.call('agents.whoami', undefined), [host])
  const location = useAgentsLocation()
  const [version, setVersion] = useState(0)
  // On a narrow screen the list and the detail take turns; a link with `sel` opens straight on the detail.
  const [listOnNarrow, setListOnNarrow] = useState(
    () => new URLSearchParams(window.location.search).get('sel') === null
  )
  // Confirmed access may read the Floor list; a member's list is filtered by the server to the Floors granted.
  const floorsAllowed = true
  const floors = useFloorsSource(host, floorsAllowed)
  const changed = useCallback(() => setVersion((n) => n + 1), [])
  const select = useCallback(
    (selection: AgentsSelection) => {
      setListOnNarrow(false)
      location.select(selection)
    },
    [location]
  )
  const orcaScreen = access.orcaScreen
  const openChat = useCallback(
    async (target: AgentsChatTarget): Promise<void> => {
      if (orcaScreen === true) {
        await host.openChat(target)
        return
      }
      select({ kind: 'chat', id: target.chatId })
    },
    [orcaScreen, host, select]
  )

  const me = who.state.data
  const value = useMemo<AgentsContextValue | null>(
    () =>
      me
        ? {
            host,
            me,
            access: { role: access.role, orcaScreen: access.orcaScreen },
            openChat,
            recheckAccess,
            floorsAllowed,
            version,
            changed,
            select,
            floorName: floors.floorName,
            floors: floors.floors,
            floorsReady: floors.floorsReady,
            tab: location.tab,
            setTab: location.setTab
          }
        : null,
    [
      host,
      me,
      access.role,
      access.orcaScreen,
      openChat,
      recheckAccess,
      floorsAllowed,
      version,
      changed,
      select,
      floors.floorName,
      floors.floors,
      floors.floorsReady,
      location.tab,
      location.setTab
    ]
  )

  if (!me || !value) {
    if (who.state.status === 'loading') {
      return <StateNotice kind="loading" />
    }
    return (
      <div className="mx-auto max-w-lg p-6">
        {failureNoticeFor('failure' in who.state ? who.state.failure : null, who.reload, t)}
      </div>
    )
  }

  const { selection } = location
  const inChat = selection.kind === 'chat'
  return (
    <AgentsContextProvider value={value}>
      <section
        aria-label={t('agents.page.title', 'Agents')}
        data-agents-page=""
        data-agents-role={access.role}
        data-agents-orca-screen={String(access.orcaScreen)}
        className="flex h-full min-h-0 w-full flex-col bg-background text-foreground"
      >
        {host.simulated ? (
          <div
            role="note"
            data-agents-simulated=""
            className="flex items-center gap-2 border-b border-status-warning-border bg-status-warning-background px-3 py-1.5 text-xs text-status-warning-foreground"
          >
            <FlaskConicalIcon aria-hidden className="size-3.5 shrink-0" />
            {t(
              'agents.simulated',
              'Simulation: made-up people, templates and issues. Nothing here is real or saved.'
            )}
          </div>
        ) : null}
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
          <aside
            className={cn(
              'min-h-0 border-border bg-card/40 md:border-r',
              listOnNarrow ? 'block' : 'hidden md:block'
            )}
          >
            <AgentsSidebar selection={selection} />
          </aside>
          <main
            className={cn(
              'min-h-0 min-w-0',
              inChat ? 'overflow-hidden' : 'scrollbar-sleek overflow-y-auto',
              listOnNarrow ? 'hidden md:block' : 'block'
            )}
          >
            {inChat ? (
              <AgentChatPane key={`${me.userId}:${selection.id}`} chatId={selection.id} />
            ) : (
              <div className="mx-auto flex max-w-4xl flex-col gap-3 px-4 pt-4 pb-16 sm:px-6">
                <div className="md:hidden">
                  <Button size="sm" variant="ghost" onClick={() => setListOnNarrow(true)}>
                    <ArrowLeftIcon aria-hidden className="size-4" />
                    {t('agents.page.back', 'All templates and instances')}
                  </Button>
                </div>
                {selection.kind === 'home' ? <AgentsHome /> : null}
                {selection.kind === 'new-template' ? <NewTemplatePanel /> : null}
                {selection.kind === 'template' ? (
                  <TemplatePanel key={selection.id} templateId={selection.id} />
                ) : null}
                {selection.kind === 'instance' ? (
                  <InstancePanel key={selection.id} instanceId={selection.id} />
                ) : null}
              </div>
            )}
          </main>
        </div>
      </section>
    </AgentsContextProvider>
  )
}
