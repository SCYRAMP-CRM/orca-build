import { useState } from 'react'
import { BotIcon, ChevronRightIcon, HomeIcon, LayersIcon, PlusIcon, SearchIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import type {
  AgentInstanceSummary,
  AgentTemplateSummary
} from '../../../../shared/agents/agents-contract'
import { useAgents, useSearchBox } from './AgentsContext'
import { Chip, EngineChip, failureNoticeFor, LoadMore, StateNotice, TabBar } from './AgentsUi'
import { useAgentsLoad, useAgentsPaged } from './use-agents-data'

type Catalog = 'templates' | 'instances'

export function AgentsSidebar({ catalog }: { catalog: Catalog }): React.JSX.Element {
  const t = useTranslate()
  const { host, version, select } = useAgents()
  const counts = useAgentsLoad(() => host.call('agents.counts', undefined), [host, version])
  const c = counts.state.status === 'ready' ? counts.state.data : null
  return (
    <nav
      aria-label={t('agents.sidebar.label', 'Agents')}
      data-agents-sidebar=""
      className="flex h-full min-h-0 w-full flex-col gap-3 p-3 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{t('agents.page.title', 'Agents')}</h2>
        <Button size="sm" variant="ghost" onClick={() => select({ kind: 'home' })}>
          <HomeIcon aria-hidden className="size-4" />
          {t('agents.home.title', 'Home')}
          {c ? (
            <span className="text-xs text-muted-foreground" data-agents-open-count="">
              {t('agents.home.openShort', '{{count}} open', { count: c.openIssues })}
            </span>
          ) : null}
        </Button>
      </div>
      <TabBar<Catalog>
        label={t('agents.sidebar.search', 'Search templates and instances')}
        value={catalog}
        onChange={(kind) => {
          if (kind !== catalog) {
            select({ kind })
          }
        }}
        tabs={[
          {
            id: 'templates',
            label: (
              <>
                {t('agents.sidebar.templates', 'Templates')}
                {c ? (
                  <span
                    data-agents-template-count=""
                    className="ml-2 rounded-md bg-muted px-1.5 py-0.5 text-xs tabular-nums"
                  >
                    {c.templates}
                  </span>
                ) : null}
              </>
            )
          },
          {
            id: 'instances',
            label: (
              <>
                {t('agents.sidebar.instances', 'Instances')}
                {c ? (
                  <span
                    data-agents-instance-count=""
                    className="ml-2 rounded-md bg-muted px-1.5 py-0.5 text-xs tabular-nums"
                  >
                    {c.instances}
                  </span>
                ) : null}
              </>
            )
          }
        ]}
      />
      <CatalogRows key={catalog} catalog={catalog} />
    </nav>
  )
}

function CatalogRows({ catalog }: { catalog: Catalog }): React.JSX.Element {
  const t = useTranslate()
  const { host, version, select } = useAgents()
  const { text, setText, query } = useSearchBox()
  const [mine, setMine] = useState(false)
  const templates = catalog === 'templates'
  const Icon = templates ? LayersIcon : BotIcon
  const list = useAgentsPaged<AgentTemplateSummary | AgentInstanceSummary>(
    (cursor) =>
      templates
        ? host.call('agents.templates.list', { query: query || undefined, limit: 50, cursor })
        : host.call('agents.instances.list', {
            query: query || undefined,
            mine: mine || undefined,
            limit: 50,
            cursor
          }),
    (row) => row.id,
    [host, version, catalog, query, mine]
  )
  const label = templates
    ? t('bots.templates.search', 'Search templates')
    : t('agents.instances.search', 'Search instances')
  const emptyText = templates
    ? query
      ? t('agents.sidebar.noTemplateMatch', 'No template matches.')
      : t('agents.sidebar.noTemplates', 'No templates yet.')
    : query || mine
      ? t('agents.sidebar.noInstanceMatch', 'No instance matches.')
      : t('agents.sidebar.noInstances', 'No instances yet. Open a template to make one.')
  return (
    <section
      role="tabpanel"
      aria-labelledby={`agents-tab-${catalog}`}
      data-agents-group={catalog}
      className="@container flex min-h-0 flex-1 flex-col gap-3"
    >
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={text}
            onChange={(event) => setText(event.target.value)}
            type="search"
            aria-label={label}
            placeholder={label}
            inset="leadingIcon"
          />
        </div>
        {templates ? (
          <Button size="sm" onClick={() => select({ kind: 'new-template' })}>
            <PlusIcon aria-hidden className="size-4" />
            {t('agents.sidebar.newTemplate', 'New')}
          </Button>
        ) : (
          <label className="flex cursor-pointer items-center gap-2 px-2 text-sm">
            <input
              type="checkbox"
              checked={mine}
              onChange={(event) => setMine(event.target.checked)}
            />
            {t('agents.sidebar.mine', 'Mine')}
          </label>
        )}
      </div>
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
        {list.status === 'error' || list.status === 'denied' ? (
          failureNoticeFor(list.failure, list.reload, t)
        ) : list.status === 'loading' && list.items.length === 0 ? (
          <StateNotice kind="loading" />
        ) : !list.items.length ? (
          <StateNotice kind="empty" title={emptyText} />
        ) : (
          <>
            <ul className="w-full divide-y divide-border" data-agents-rows="">
              {list.items.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className="flex w-full min-w-0 items-center gap-2 rounded-md px-1.5 py-3 @xl:gap-3 @xl:px-2.5 text-left hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                    onClick={() =>
                      select({
                        kind: 'currentVersion' in row ? 'template' : 'instance',
                        id: row.id
                      })
                    }
                  >
                    <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 @xl:flex-row @xl:items-center @xl:gap-4">
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {row.name}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                        {'currentVersion' in row
                          ? t('agents.createdBy', 'Created by {{name}}', { name: row.creatorName })
                          : row.templateName
                            ? `${t('agents.instance.template', 'Template')} · ${row.templateName} v${row.templateVersion}`
                            : t('agents.instance.noTemplate', 'Made before templates')}
                      </span>
                    </span>
                    {'currentVersion' in row ? (
                      <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
                        <Chip>v{row.currentVersion}</Chip>
                        <span className="text-muted-foreground">
                          {t('agents.sidebar.instancesShort', '{{count}} inst.', {
                            count: row.instanceCount
                          })}
                        </span>
                      </span>
                    ) : (
                      <>
                        <span className="hidden max-w-40 truncate text-xs text-muted-foreground @xl:block">
                          {t('agents.owner', 'Owner {{name}}', { name: row.ownerName })}
                        </span>
                        <EngineChip engine={row.engine} />
                      </>
                    )}
                    <ChevronRightIcon
                      aria-hidden
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                  </button>
                </li>
              ))}
            </ul>
            <LoadMore
              hasMore={list.hasMore}
              loading={list.loadingMore}
              onMore={list.loadMore}
              shown={list.items.length}
              total={list.total}
            />
          </>
        )}
      </div>
    </section>
  )
}
