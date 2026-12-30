import { ChoicePills } from './ui/choice-pills'
import { CODEBASE_LIST_MODES, setCodebaseListMode, useCodebaseListMode } from './codebase-list-mode'
import { useTranslate } from '@/i18n/use-translate'

export function CodebaseListSetting() {
  const t = useTranslate()
  const mode = useCodebaseListMode()
  return (
    <div className="mb-4 flex flex-col gap-2">
      <p id="codebase-list-h" className="text-body-md text-ink">
        {t('auto.web.accounts.CodebaseListSetting.bf42639d69', 'Codebases as')}
      </p>
      <p className="max-w-[64ch] text-body-sm text-body">
        {t(
          'auto.web.accounts.CodebaseListSetting.0d7faa329f',
          'Cards show what is filled in and what is missing for each codebase, and open one with a tap. The table is the list the Codebases tab had before. Kept on this device only.'
        )}
      </p>
      <ChoicePills
        label={t('auto.web.accounts.CodebaseListSetting.bf42639d69', 'Codebases as')}
        options={CODEBASE_LIST_MODES.map((o) => ({ value: o.value, label: o.label }))}
        value={mode}
        onChange={setCodebaseListMode}
      />
    </div>
  )
}
