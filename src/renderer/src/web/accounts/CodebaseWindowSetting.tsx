import { SegmentedControl } from './ui/segmented-control'
import { setCodebaseWindowWay, useCodebaseWindowWay } from './codebase-window'
import { useTranslate } from '@/i18n/use-translate'

export function CodebaseWindowSetting() {
  const t = useTranslate()
  const value = useCodebaseWindowWay()
  return (
    <div className="mb-4 flex flex-col gap-2">
      <p className="text-body-md text-ink">
        {t('auto.web.accounts.CodebaseWindowSetting.0181ea0530', 'Codebase window')}
      </p>
      <SegmentedControl
        className="self-start"
        label={t('auto.web.accounts.CodebaseWindowSetting.0181ea0530', 'Codebase window')}
        value={value}
        onChange={setCodebaseWindowWay}
        options={[
          {
            value: 'beside',
            label: t('auto.web.accounts.CodebaseWindowSetting.ddfd7eec3b', 'Beside the Assistant')
          },
          {
            value: 'over',
            label: t('auto.web.accounts.CodebaseWindowSetting.0f80cd9308', 'Over everything')
          }
        ]}
      />
      <p className="max-w-[64ch] text-body-sm text-body">
        {t(
          'auto.web.accounts.CodebaseWindowSetting.e61d738c93',
          "Beside the Assistant: a codebase opens in the part of the screen the Assistant leaves, so you can keep using the Assistant next to it, and the window follows the Assistant when you open, close or drag it. While the window is open, Esc typed in the Assistant does nothing (Esc anywhere else, the window's cross and Back close the window). Over everything: the window covers the whole page, the Assistant too, as it did before. With the Assistant shut, floating or maximized, and on a phone, the window is the same either way. A window that is already open keeps the way it opened with. Kept on this device only."
        )}
      </p>
    </div>
  )
}
