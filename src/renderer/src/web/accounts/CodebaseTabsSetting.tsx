import { Switch } from './ui/switch'
import { setFiveCodebaseTabs, useFiveCodebaseTabs } from './codebase-tabs-mode'

// Deployment included (BE, FE, Deployment, Database, Env). Their data is kept either way. Kept on this device only.
export function CodebaseTabsSetting() {
  const five = useFiveCodebaseTabs()
  return (
    <div className="mb-4 flex items-start gap-3">
      <Switch
        id="codebase-five-tabs"
        checked={five}
        onCheckedChange={setFiveCodebaseTabs}
        className="mt-0.5"
      />
      <div className="flex flex-col gap-1">
        <label htmlFor="codebase-five-tabs" className="text-body-md text-ink">
          Show all five codebase tabs
        </label>
        <p className="max-w-[64ch] text-body-sm text-body">
          A codebase has four tabs for now: Frontend, Backend, DB and Env (the environment
          variables). On: the old five come back (BE, FE, Deployment, Database and Env). Nothing is
          taken away either way. Kept on this device only.
        </p>
      </div>
    </div>
  )
}
