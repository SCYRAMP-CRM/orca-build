import { ChoicePills } from './ui/choice-pills'
import { CODEBASE_LIST_MODES, setCodebaseListMode, useCodebaseListMode } from './codebase-list-mode'

export function CodebaseListSetting() {
  const mode = useCodebaseListMode()
  return (
    <div className="mb-4 flex flex-col gap-2">
      <p id="codebase-list-h" className="text-body-md text-ink">
        Codebases as
      </p>
      <p className="max-w-[64ch] text-body-sm text-body">
        Cards show what is filled in and what is missing for each codebase, and open one with a tap.
        The table is the list the Codebases tab had before. Kept on this device only.
      </p>
      <ChoicePills
        label="Codebases as"
        options={CODEBASE_LIST_MODES.map((o) => ({ value: o.value, label: o.label }))}
        value={mode}
        onChange={setCodebaseListMode}
      />
    </div>
  )
}
