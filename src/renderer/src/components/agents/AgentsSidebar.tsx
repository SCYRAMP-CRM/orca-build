import { useState } from 'react'
import { HomeIcon, PlusIcon, SearchIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type {
  AgentInstanceSummary,
  AgentTemplateSummary
} from '../../../../shared/agents/agents-contract'
import type { AgentsFailure } from './agents-api'
import type { AgentsSelection } from './agents-model'
import { useAgents, useSearchBox } from './AgentsContext'
import { EngineChip, failureNoticeFor, LoadMore, StateNotice, floorCountLabel } from './AgentsUi'
import { useAgentsLoad, useAgentsPaged } from './use-agents-data'

/**
 * The left list: Home, then Templates and Instances as two separate groups with the counts the server says this
 * person may see. A search uses `agents.search`; with no search each group pages on its own.
 */
export function AgentsSidebar({ selection }: { selection: AgentsSelection }): React.JSX.Element {
  const t = useTranslate()
  const { host, version, select, me } = useAgents()
  const { text, setText, query } = useSearchBox()
  const [mine, setMine] = useState(false)
  const counts = useAgentsLoad(() => host.call('agents.counts', undefined), [host, version])
  const searching = query !== ''
  const found = useAgentsLoad(
    () =>
      searching
        ? host.call('agents.search', { kind: 'all', query, limit: 30 })
        : Promise.resolve(null),
    [host, query, searching, version]
  )
  const templates = useAgentsPaged(
    (cursor) => host.call('agents.templates.list', { limit: 50, cursor }),
    (tpl) => tpl.id,
    [host, version, searching]
  )
  const instances = useAgentsPaged(
    (cursor) => host.call('agents.instances.list', { mine: mine || undefined, limit: 50, cursor }),
    (instance) => instance.id,
    [host, version, mine, searching]
  )
  const c = counts.state.data

  const templateRows: AgentTemplateSummary[] = searching
    ? (found.state.data?.templates ?? [])
    : templates.items
  const instanceRows: AgentInstanceSummary[] = searching
    ? (found.state.data?.instances ?? []).filter((i) => !mine || i.ownerUserId === me.userId)
    : instances.items

  return (
    <nav
      aria-label={t('agents.sidebar.label', 'Agents')}
      data-agents-sidebar=""
      className="flex h-full min-h-0 flex-col gap-3 p-3"
    >
      <div className="relative">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label={t('agents.sidebar.search', 'Search templates and instances')}
          placeholder={t('agents.sidebar.search', 'Search templates and instances')}
          inset="leadingIcon"
        />
      </div>

      <button
        type="button"
        onClick={() => select({ kind: 'home' })}
        aria-current={selection.kind === 'home' ? 'page' : undefined}
        className={cn(
          'flex items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring',
          selection.kind === 'home' && 'bg-accent font-medium'
        )}
      >
        <HomeIcon aria-hidden className="size-4" />
        <span className="flex-1">{t('agents.home.title', 'Home')}</span>
        {c ? (
          <span className="text-xs text-muted-foreground" data-agents-open-count="">
            {t('agents.home.openShort', '{{count}} open', { count: c.openIssues })}
          </span>
        ) : null}
      </button>

      <div className="scrollbar-sleek -mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1">
        <section
          aria-label={t('agents.sidebar.templates', 'Templates')}
          data-agents-group="templates"
        >
          <div className="mb-1 flex items-center gap-2 px-1">
            <h3 className="flex-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {t('agents.sidebar.templates', 'Templates')}
              {c ? <span data-agents-template-count=""> · {c.templates}</span> : null}
            </h3>
            <Button size="xs" variant="ghost" onClick={() => select({ kind: 'new-template' })}>
              <PlusIcon aria-hidden className="size-3.5" />
              {t('agents.sidebar.newTemplate', 'New')}
            </Button>
          </div>
          <Rows
            loading={
              searching
                ? found.state.status === 'loading' && !found.state.data
                : templates.status === 'loading' && templates.items.length === 0
            }
            failure={
              searching
                ? found.state.status === 'error' || found.state.status === 'denied'
                  ? found.state.failure
                  : null
                : templates.status === 'error' || templates.status === 'denied'
                  ? templates.failure
                  : null
            }
            onRetry={searching ? found.reload : templates.reload}
            empty={templateRows.length === 0}
            emptyText={
              searching
                ? t('agents.sidebar.noTemplateMatch', 'No template matches.')
                : t('agents.sidebar.noTemplates', 'No templates yet.')
            }
          >
            {templateRows.map((tpl) => (
              <li key={tpl.id}>
                <Row
                  active={selection.kind === 'template' && selection.id === tpl.id}
                  onClick={() => select({ kind: 'template', id: tpl.id })}
                  title={tpl.name}
                  meta={
                    <>
                      {t('agents.createdBy', 'Created by {{name}}', { name: tpl.creatorName })}
                      {tpl.ownerUserId !== tpl.creatorUserId
                        ? ` · ${t('agents.owner', 'Owner {{name}}', { name: tpl.ownerName })}`
                        : ''}
                    </>
                  }
                  chips={
                    <>
                      <span className="text-[11px] text-muted-foreground">
                        v{tpl.currentVersion}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {t('agents.sidebar.instancesShort', '{{count}} inst.', {
                          count: tpl.instanceCount
                        })}
                      </span>
                    </>
                  }
                />
              </li>
            ))}
          </Rows>
          {!searching && templates.hasMore ? (
            <LoadMore
              hasMore
              loading={templates.loadingMore}
              onMore={templates.loadMore}
              shown={templates.items.length}
              total={templates.total}
            />
          ) : null}
        </section>

        <section
          aria-label={t('agents.sidebar.instances', 'Instances')}
          data-agents-group="instances"
        >
          <div className="mb-1 flex items-center gap-2 px-1">
            <h3 className="flex-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {t('agents.sidebar.instances', 'Instances')}
              {c ? <span data-agents-instance-count=""> · {c.instances}</span> : null}
            </h3>
            <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={mine}
                onChange={(event) => setMine(event.target.checked)}
              />
              {t('agents.sidebar.mine', 'Mine')}
            </label>
          </div>
          <Rows
            loading={
              searching
                ? found.state.status === 'loading' && !found.state.data
                : instances.status === 'loading' && instances.items.length === 0
            }
            failure={
              searching
                ? found.state.status === 'error' || found.state.status === 'denied'
                  ? found.state.failure
                  : null
                : instances.status === 'error' || instances.status === 'denied'
                  ? instances.failure
                  : null
            }
            onRetry={searching ? found.reload : instances.reload}
            empty={instanceRows.length === 0}
            emptyText={
              searching
                ? t('agents.sidebar.noInstanceMatch', 'No instance matches.')
                : t('agents.sidebar.noInstances', 'No instances yet. Open a template to make one.')
            }
          >
            {instanceRows.map((instance) => (
              <li key={instance.id}>
                <Row
                  active={selection.kind === 'instance' && selection.id === instance.id}
                  onClick={() => select({ kind: 'instance', id: instance.id })}
                  title={instance.name}
                  meta={
                    <>
                      {instance.templateName
                        ? `${instance.templateName}${instance.templateVersion ? ` v${instance.templateVersion}` : ''}`
                        : t('agents.instance.noTemplate', 'Made before templates')}
                      {' · '}
                      {t('agents.owner', 'Owner {{name}}', { name: instance.ownerName })}
                    </>
                  }
                  chips={
                    <>
                      <EngineChip engine={instance.engine} />
                      <span className="text-[11px] text-muted-foreground">
                        {floorCountLabel(t, instance.floorCount)}
                      </span>
                    </>
                  }
                />
              </li>
            ))}
          </Rows>
          {!searching && instances.hasMore ? (
            <LoadMore
              hasMore
              loading={instances.loadingMore}
              onMore={instances.loadMore}
              shown={instances.items.length}
              total={instances.total}
            />
          ) : null}
        </section>
      </div>
    </nav>
  )
}

function Rows({
  loading,
  failure,
  onRetry,
  empty,
  emptyText,
  children
}: {
  loading: boolean
  failure: AgentsFailure | null
  onRetry: () => void
  empty: boolean
  emptyText: string
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  if (loading) {
    return <StateNotice kind="loading" />
  }
  if (failure) {
    return failureNoticeFor(failure, onRetry, t)
  }
  if (empty) {
    return <p className="px-2 py-2 text-xs text-muted-foreground">{emptyText}</p>
  }
  return (
    <ul
      className="scrollbar-sleek flex max-h-72 flex-col gap-0.5 overflow-y-auto"
      data-agents-rows=""
    >
      {children}
    </ul>
  )
}

function Row({
  active,
  onClick,
  title,
  meta,
  chips
}: {
  active: boolean
  onClick: () => void
  title: string
  meta: React.ReactNode
  chips: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'flex w-full min-w-0 flex-col gap-0.5 rounded-md px-2.5 py-2 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring',
        active && 'bg-accent'
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className={cn('min-w-0 flex-1 truncate text-sm', active && 'font-medium')}>
          {title}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">{chips}</span>
      </span>
      <span className="truncate text-[11px] text-muted-foreground">{meta}</span>
    </button>
  )
}
