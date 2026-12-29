import { useEffect, useRef, useState } from 'react'
import { PaperclipIcon, PencilIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { useKnowledge, useKnowledgeState } from '../KnowledgeContext'
import { KnowledgeMarkdown } from '../KnowledgeMarkdown'
import type { NodePage, Section } from '../knowledge-types'
import { FactList } from './FactList'
import { readBase64 } from './file-base64'
import { ItemSection } from './ItemSection'
import { Heading, PanelFrame, PathLine } from './PanelFrame'

const FILE_LIMIT = 50 * 1024 * 1024

export function sectionName(t: Translate, section: Section): string {
  const names: Record<Section, string> = {
    steps: t('web.knowledge.section.steps', 'Steps'),
    documents: t('web.knowledge.section.documents', 'Documents'),
    tasks: t('web.knowledge.section.tasks', 'Tasks'),
    reports: t('web.knowledge.section.reports', 'Reports'),
    files: t('web.knowledge.section.files', 'Files'),
    crm: t('web.knowledge.section.crm', 'CRM entries'),
    history: t('web.knowledge.section.history', 'What changed')
  }
  return names[section]
}

function useNodePage(id: string): NodePage | null {
  const session = useKnowledge()
  const { structure, data } = useKnowledgeState()
  const [page, setPage] = useState<NodePage | null>(null)
  useEffect(() => {
    let live = true
    // Running through the tree with the arrow keys must not ask for every node on the way.
    const timer = window.setTimeout(
      () => {
        session
          .request('node.get', { structure, id })
          .then((next) => {
            if (live) {
              setPage(next)
            }
          })
          .catch(() => {
            if (live) {
              session.openPanel(null)
            }
          })
      },
      page === null ? 0 : 60
    )
    return () => {
      live = false
      window.clearTimeout(timer)
    }
    // `page` only decides how soon the next one is asked for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, structure, id, data])
  return page
}

export function NodePanel({ id }: { id: string }): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const page = useNodePage(id)
  const known = session.store.get(id)?.card
  if (!page || page.card.id !== id) {
    return (
      <PanelFrame title={known?.name ?? ''}>
        <div aria-busy className="h-40" />
      </PanelFrame>
    )
  }
  return <NodePageView key={id} page={page} t={t} />
}

function NodePageView({ page, t }: { page: NodePage; t: Translate }): React.JSX.Element {
  const session = useKnowledge()
  const locale = useIntlLocale()
  const { structure, structures, at } = useKnowledgeState()
  const { card, path } = page
  const mayEdit = at === null && card.right === 'edit'
  const mayAdd = at === null && card.right !== 'view'
  const personal = structure !== 'main'
  const full = page.sections.filter((one) => one.count > 0)
  const empty = page.sections.filter((one) => one.count === 0 && one.section !== 'steps')
  const marked = session.store.get(card.id)?.card.mark ?? card.mark

  return (
    <PanelFrame title={card.name} above={<PathLine path={path} />}>
      <Note key={page.note} page={page} mayEdit={mayEdit} />
      <AskHere id={card.id} name={card.name} />
      {mayAdd ? (
        <div className="flex flex-wrap gap-2">
          {mayEdit ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => session.place({ kind: 'move', card })}
            >
              {t('web.knowledge.move', 'Move')}
            </Button>
          ) : null}
          {personal && marked === 'new' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                void session.apply(async () => {
                  await session.request('node.fine', { structure, id: card.id })
                  return { change: 0 }
                }, null)
              }
            >
              {t('web.knowledge.fine', 'Fine here')}
            </Button>
          ) : null}
          {personal && marked === 'moved' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                void session.apply(
                  () => session.request('node.unplace', { structure, id: card.id }),
                  t('web.knowledge.backToMainDone', '{{name}} is back at its place in Main', {
                    name: card.name
                  })
                )
              }
            >
              {t('web.knowledge.useMain', 'Use the place in Main')}
            </Button>
          ) : null}
        </div>
      ) : null}
      <FactList
        node={card.id}
        name={card.name}
        facts={page.facts}
        ended={page.ended ?? []}
        mayEdit={mayEdit}
        mayAdd={mayAdd}
      />
      {full.map(({ section, count, first }) => (
        <ItemSection
          key={section}
          node={card.id}
          section={section}
          name={sectionName(t, section)}
          count={count}
          first={first}
          locale={locale}
          mayEdit={mayEdit}
        />
      ))}
      {mayAdd ? <AttachFile node={card.id} /> : null}
      {empty.length > 0 ? (
        <p className="knowledge-dim text-xs">
          {t('web.knowledge.emptySections', 'Nothing here yet: {{names}}.', {
            names: empty.map((one) => sectionName(t, one.section)).join(', ')
          })}
        </p>
      ) : null}
      {page.also.length > 0 ? (
        <div>
          <Heading text={t('web.knowledge.also', 'Its place in the other structures')} />
          {page.also.map((one) => (
            <p key={one.structure} className="knowledge-dim text-xs">
              {structures.find((s) => s.id === one.structure)?.name}:{' '}
              {one.path.map((step) => step.name).join(' › ')}
            </p>
          ))}
        </div>
      ) : null}
    </PanelFrame>
  )
}

function Note({ page, mayEdit }: { page: NodePage; mayEdit: boolean }): React.JSX.Element | null {
  const t = useTranslate()
  const session = useKnowledge()
  const [draft, setDraft] = useState<string | null>(null)
  const [name, setName] = useState(page.card.name)
  if (draft !== null) {
    const save = (): void => {
      void session
        .apply(
          () =>
            session.request('node.edit', {
              id: page.card.id,
              ...(name.trim() && name.trim() !== page.card.name ? { name: name.trim() } : {}),
              ...(draft === page.note ? {} : { note: draft })
            }),
          t('web.knowledge.saved', 'Saved')
        )
        .then((ok) => (ok ? setDraft(null) : undefined))
    }
    return (
      <div className="space-y-2">
        <input
          value={name}
          aria-label={t('web.knowledge.name', 'Name')}
          className="knowledge-field h-9 w-full rounded-md px-3 text-sm font-medium"
          onChange={(event) => setName(event.target.value)}
        />
        <Textarea
          autoFocus
          value={draft}
          rows={Math.min(16, Math.max(5, draft.split('\n').length + 2))}
          aria-label={t('web.knowledge.text', 'Text')}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              save()
            } else if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              setDraft(null)
            }
          }}
        />
        <div className="flex gap-2">
          <Button type="button" size="sm" onClick={save}>
            {t('web.knowledge.save', 'Save')}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
            {t('web.knowledge.cancel', 'Cancel')}
          </Button>
        </div>
      </div>
    )
  }
  if (!page.note && !mayEdit) {
    return null
  }
  return (
    <div>
      {page.note ? <KnowledgeMarkdown text={page.note} /> : null}
      {mayEdit ? (
        <Button
          type="button"
          variant="ghost-muted"
          size="xs"
          className="mt-1 -ml-2"
          onClick={() => setDraft(page.note)}
        >
          <PencilIcon aria-hidden />
          {page.note
            ? t('web.knowledge.edit', 'Edit')
            : t('web.knowledge.write', 'Write something here')}
        </Button>
      ) : null}
    </div>
  )
}

function AskHere({ id, name }: { id: string; name: string }): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const [q, setQ] = useState('')
  const label = t('web.knowledge.askHere', 'Ask about {{name}} and what is below it', { name })
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (q.trim()) {
          void session.ask(q.trim(), id)
        }
      }}
    >
      <input
        value={q}
        aria-label={label}
        placeholder={label}
        enterKeyHint="go"
        className="knowledge-field h-9 w-full rounded-md px-3 text-sm"
        onChange={(event) => setQ(event.target.value)}
      />
    </form>
  )
}

function AttachFile({ node }: { node: string }): React.JSX.Element {
  const t = useTranslate()
  const session = useKnowledge()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  async function put(file: File): Promise<void> {
    if (file.size > FILE_LIMIT) {
      session.say(t('web.knowledge.tooBig', 'This file is over 50 MB.'), true)
      return
    }
    setBusy(true)
    const base64 = await readBase64(file)
    await session.apply(
      () => session.request('file.put', { node, name: file.name, type: file.type, base64 }),
      t('web.knowledge.attached', '{{name}} attached', { name: file.name })
    )
    setBusy(false)
  }
  return (
    <div>
      <input
        ref={input}
        type="file"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) {
            void put(file)
          }
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        <PaperclipIcon aria-hidden />
        {t('web.knowledge.attach', 'Attach a file')}
      </Button>
    </div>
  )
}
