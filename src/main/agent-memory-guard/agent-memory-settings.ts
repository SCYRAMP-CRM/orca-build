import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export type AgentMemorySettings = {
  /** False: the guard does not run. */
  enabled: boolean
  /** Asked for limits. None are built, so the guard says so and only records. */
  enforce: boolean
  perJobGb: number
  totalGb: number
}

const OFF: AgentMemorySettings = { enabled: false, enforce: false, perJobGb: 12, totalGb: 32 }

export function agentMemorySettingsPath(dataDir: string): string {
  return join(dataDir, 'agent-jobs', 'limits.json')
}

function parse(text: string): AgentMemorySettings | null {
  // Windows PowerShell writes a byte order mark.
  const value: unknown = JSON.parse(text.replace(/^\uFEFF/, ''))
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const {
    enabled,
    enforce = OFF.enforce,
    perJobGb = OFF.perJobGb,
    totalGb = OFF.totalGb
  }: Partial<Record<keyof AgentMemorySettings, unknown>> = value
  const isSize = (size: unknown): size is number =>
    typeof size === 'number' && Number.isFinite(size) && size > 0
  return typeof enabled === 'boolean' &&
    typeof enforce === 'boolean' &&
    isSize(perJobGb) &&
    isSize(totalGb)
    ? { enabled, enforce, perJobGb, totalGb }
    : null
}

/** Everything is off unless the file says otherwise: an update alone changes nothing. */
export async function readAgentMemorySettings(
  dataDir: string,
  log: (message: string) => void
): Promise<AgentMemorySettings> {
  const path = agentMemorySettingsPath(dataDir)
  try {
    const settings = parse(await readFile(path, 'utf8'))
    if (settings) {
      return settings
    }
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return OFF
    }
  }
  log(`${path} could not be read; the memory guard stays off`)
  return OFF
}
