import type { TempDirs } from './full-access-temp'
import type { PathFacts } from './paths'

export type HoldKind = 'live' | 'public' | 'paid' | 'delete' | 'person' | 'unknown'
export type Hold = { kind: HoldKind; say: string }
export type HoldDecision = { act: 'go' } | { act: 'hold'; kind: HoldKind; say: string }

export type HoldContext = PathFacts & {
  /** The text of a file, or null when it cannot be read. Never called on a path outside the call. */
  readText: (path: string) => string | null
  /** How deep inside `bash -c`, `$(...)` and scripts this reading is. */
  depth: number
  /** Inside a script that was read: it may not start other scripts. */
  inScript: boolean
  /** The call starts something in the background, so a process number in it may be its own. */
  startedHere: boolean
  /** The owner chose Full access: what cannot be read passes, and only a recognised step waits. */
  fullAccess?: boolean | undefined
  /** Every process this text stops is shown to be the job's own. */
  ownKills?: boolean | undefined
  /** The call is PowerShell, so its method calls are read in Full access. */
  powershell?: boolean | undefined
  /** The folder of the script being read, for `$PSScriptRoot` and its like. */
  scriptDir?: string | undefined
  /** The temp variables of the job's programs, for Full access. */
  tempDirs?: TempDirs | undefined
}

export const MAX_COMMAND_CHARS = 20_000
export const MAX_SCRIPT_BYTES = 256 * 1024
export const MAX_DEPTH = 6

export const hold = (kind: HoldKind, say: string): Hold => ({ kind, say: clip(redact(say)) })

export function clip(text: string, max = 200): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

/** Takes secrets out of words that go to the owner: no password, token or key is ever shown. */
export function redact(text: string): string {
  return text
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+(?::[^\s/@]*)?@/gi, '$1')
    .replace(/\b(bearer|basic|token)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 …')
    .replace(
      /(--?(?:password|passwd|pwd|token|secret|api[-_]?key|auth|access[-_]?key|private[-_]?key|pass)\b)[=\s]+\S+/gi,
      '$1 …'
    )
    .replace(
      /\b([A-Za-z_]*(?:PASSWORD|PASSWD|TOKEN|SECRET|API_?KEY|ACCESS_?KEY|PRIVATE_?KEY)[A-Za-z_]*)=\S+/g,
      '$1=…'
    )
    .replace(
      /\b(?:ghp|gho|ghu|ghs|ghr|github_pat|sk|pk|rk|xox[abprs]|AKIA|AIza|ya29)[-_A-Za-z0-9.]{12,}/g,
      '…'
    )
    .replace(/(?<![-\w])(-p)[^\s-]\S{3,}/g, '$1…')
}
