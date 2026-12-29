import { useEffect, useState } from 'react'
import { BanIcon, CheckIcon, CopyIcon, EyeIcon, EyeOffIcon, LockIcon } from 'lucide-react'
import { toast } from './ui/sonner'
import { Button } from './ui/button'
import { Input } from './ui/input'
import {
  PASSWORD_STATE_WORDS,
  PASSWORD_WORDS,
  PLATFORM_PASSWORD_LIMIT,
  type PasswordState
} from '../../../../shared/accounts-tabs/platform-password'
import { REVEAL_SECONDS } from './EmailModal'
import {
  disablePlatformPassword,
  enablePlatformPassword,
  revealPlatformPassword
} from './platform-edit-data'
import { humanOnly, onHuman } from './human-guard'

const fieldClass =
  'h-9 min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring'
/** The app's own touch rule (the Edit buttons use it): 44 px high on a touch screen, and the usual small size with a mouse. */
const TOUCH = 'pointer-coarse:h-11 pointer-coarse:px-3'
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Reveal, Copy and Hide for one platform account's stored password. The password is asked of the Server for this one reveal, shown for REVEAL_SECONDS, then hidden; nothing is logged or kept here. */
export function PlatformPasswordReveal({ id, name }: { id: string; name: string }) {
  const [shown, setShown] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (shown === null) return
    const t = setTimeout(() => setShown(null), REVEAL_SECONDS * 1000)
    return () => clearTimeout(t)
  }, [shown])
  const reveal = async () => {
    setBusy(true)
    try {
      setShown(await revealPlatformPassword(id))
    } catch (e) {
      toast.error(message(e))
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    if (shown === null) return
    try {
      await navigator.clipboard.writeText(shown)
      toast.success('Password copied.')
    } catch {
      toast.error("The copy didn't work here. Select the password and copy it.")
    }
  }
  if (shown === null)
    return (
      <span {...humanOnly} data-platform-reveal>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className={TOUCH}
          disabled={busy}
          aria-label={`Reveal the password of ${name}`}
          onClick={onHuman(() => void reveal())}
        >
          <EyeIcon aria-hidden />
          Reveal password
        </Button>
      </span>
    )
  return (
    <span
      {...humanOnly}
      data-platform-reveal
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center gap-2"
    >
      <span data-private="" className="font-mono text-code-sm break-all text-body-strong">
        {shown}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={TOUCH}
        aria-label={`Copy the password of ${name}`}
        onClick={onHuman(() => void copy())}
      >
        <CopyIcon aria-hidden />
        Copy
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={TOUCH}
        aria-label={`Hide the password of ${name}`}
        onClick={() => setShown(null)}
      >
        <EyeOffIcon aria-hidden />
        Hide
      </Button>
      <span className="text-caption text-body">Hides in {REVEAL_SECONDS} seconds.</span>
    </span>
  )
}

/**
 * The password part of the Add and Edit forms: the write-only box, what the row says about its password, Reveal, and Disable / Enable password. `accountId` is null in the Add form (nothing is stored yet).
 * `onChanged` asks the list behind to read again after a Disable or Enable. It sits inside the form's human-only container, so every control here is fenced.
 */
export function PlatformPasswordBox({
  accountId,
  name,
  initial,
  value,
  onChange,
  onChanged
}: {
  accountId: string | null
  name: string
  initial: PasswordState
  value: string
  onChange: (v: string) => void
  onChanged: () => void
}) {
  const [state, setState] = useState<PasswordState>(initial)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const held = state === 'stored' || state === 'disabled'
  const placeholder = held
    ? PASSWORD_WORDS.placeholderStored
    : state === 'crm-only'
      ? PASSWORD_WORDS.placeholderCrmOnly
      : PASSWORD_WORDS.placeholderNone

  const setOff = async (off: boolean) => {
    if (accountId === null) return
    setBusy(true)
    try {
      if (off) await disablePlatformPassword(accountId)
      else await enablePlatformPassword(accountId)
      setState(off ? 'disabled' : 'stored')
      setAsking(false)
      toast.success(off ? 'Password disabled.' : 'Password enabled.')
      onChanged()
    } catch (e) {
      toast.error(message(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div {...humanOnly} className="flex flex-col gap-2" data-platform-password-box>
      <label className="flex flex-col gap-1 text-caption text-body">
        <span className="inline-flex items-center gap-1.5">
          <LockIcon aria-hidden className="size-3.5" />
          {PASSWORD_WORDS.box}
        </span>
        <Input
          data-platform-password
          data-private=""
          className={fieldClass}
          type="password"
          value={value}
          maxLength={PLATFORM_PASSWORD_LIMIT}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="new-password"
          spellCheck={false}
          placeholder={placeholder}
        />
      </label>
      <p data-password-state className="text-body-sm text-body-strong">
        {PASSWORD_STATE_WORDS[state]}
      </p>
      {accountId !== null && state === 'stored' && (
        <PlatformPasswordReveal id={accountId} name={name} />
      )}
      {accountId !== null &&
        state === 'stored' &&
        (asking ? (
          <div
            role="group"
            aria-label="Disable this password?"
            className="flex flex-wrap items-center gap-2 text-body-sm text-body-strong"
          >
            <span>Disable the password? You can enable it again.</span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className={TOUCH}
              disabled={busy}
              onClick={onHuman(() => void setOff(true))}
            >
              Yes, disable
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={TOUCH}
              onClick={() => setAsking(false)}
            >
              Keep it
            </Button>
          </div>
        ) : (
          <div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className={TOUCH}
              onClick={() => setAsking(true)}
            >
              <BanIcon aria-hidden />
              Disable password
            </Button>
          </div>
        ))}
      {accountId !== null && state === 'disabled' && (
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className={TOUCH}
            disabled={busy}
            onClick={onHuman(() => void setOff(false))}
          >
            <CheckIcon aria-hidden />
            Enable password
          </Button>
        </div>
      )}
      <p className="text-caption text-body">
        {accountId === null ? PASSWORD_WORDS.boxHelpNew : PASSWORD_WORDS.boxHelp}
      </p>
    </div>
  )
}
