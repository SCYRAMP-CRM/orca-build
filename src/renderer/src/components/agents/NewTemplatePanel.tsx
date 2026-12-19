import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { EMPTY_TEMPLATE_CONTENT, parseIdList } from './agents-model'
import { useAgents } from './AgentsContext'
import { ActionError, Field, selectClass, textareaClass, useAgentsAction } from './AgentsUi'
import { isTemplateMemory, useTemplateDraft } from './template-draft'

export function NewTemplatePanel(): React.JSX.Element {
  const t = useTranslate()
  const { host, changed, select, me } = useAgents()
  const draft = useTemplateDraft(`${me.userId}:new`, EMPTY_TEMPLATE_CONTENT, '', 0)
  const create = useAgentsAction()
  const [skills, setSkills] = useState(draft.content.skills.join(', '))
  const [tools, setTools] = useState(draft.content.tools.join(', '))

  async function submit(): Promise<void> {
    const created = await create.run((requestKey) =>
      host.call('agents.templates.create', {
        name: draft.name.trim(),
        content: draft.content,
        requestKey
      })
    )
    if (created) {
      draft.discard()
      changed()
      select({ kind: 'template', id: created.id })
    }
  }

  return (
    <form
      data-agents-panel="new-template"
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <h2 className="text-xl font-semibold">{t('agents.template.new', 'New Agent Template')}</h2>
      <p className="text-sm text-muted-foreground">
        {t(
          'agents.template.newHint',
          'A template is a versioned set of instructions, context, skills, memory and tools. Instances are made from it.'
        )}
      </p>
      <Field label={t('agents.template.name', 'Name')} htmlFor="agents-new-template-name">
        <Input
          id="agents-new-template-name"
          value={draft.name}
          onChange={(event) => draft.setName(event.target.value)}
          autoFocus
        />
      </Field>
      <Field
        label={t('agents.template.instructions', 'Instructions')}
        htmlFor="agents-new-template-ins"
      >
        <textarea
          id="agents-new-template-ins"
          className={cn(textareaClass, 'min-h-32')}
          value={draft.content.instructions}
          onChange={(event) => draft.setContent({ instructions: event.target.value })}
        />
      </Field>
      <Field label={t('agents.template.context', 'Context')} htmlFor="agents-new-template-ctx">
        <textarea
          id="agents-new-template-ctx"
          className={cn(textareaClass, 'min-h-20')}
          value={draft.content.context}
          onChange={(event) => draft.setContent({ context: event.target.value })}
        />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label={t('agents.template.skills', 'Skills')} htmlFor="agents-new-template-skills">
          <Input
            id="agents-new-template-skills"
            value={skills}
            onChange={(event) => {
              setSkills(event.target.value)
              draft.setContent({ skills: parseIdList(event.target.value) })
            }}
          />
        </Field>
        <Field label={t('agents.template.memory', 'Permitted memory')}>
          <select
            className={selectClass}
            value={draft.content.memory}
            onChange={(event) => {
              const memory = event.target.value
              if (isTemplateMemory(memory)) {
                draft.setContent({ memory })
              }
            }}
          >
            <option value="none">{t('agents.memory.none', 'No memory')}</option>
            <option value="own">{t('agents.memory.own', 'Its own memory')}</option>
            <option value="shared-floor">
              {t('agents.memory.shared', 'Shared with its Floor')}
            </option>
          </select>
        </Field>
        <Field
          label={t('agents.template.tools', 'Permitted tools')}
          htmlFor="agents-new-template-tools"
        >
          <Input
            id="agents-new-template-tools"
            value={tools}
            onChange={(event) => {
              setTools(event.target.value)
              draft.setContent({ tools: parseIdList(event.target.value) })
            }}
          />
        </Field>
      </div>
      <ActionError error={create.error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => select({ kind: 'home' })}>
          {t('agents.cancel', 'Cancel')}
        </Button>
        <Button type="submit" disabled={!draft.name.trim() || create.busy}>
          {t('agents.template.create', 'Create template')}
        </Button>
      </div>
    </form>
  )
}
