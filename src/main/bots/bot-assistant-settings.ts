// The Assistant's switch and worker limit, in one small file beside the profile so the rest of Orca's
// settings are untouched: `assistant-chat.json`. Absent or unreadable means off, with the default limit.
import {
  existsSync,
  promises as fsp,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { type AssistantChatSettings, assistantChatSettings } from '../../shared/bots/bot-assistant'

const FILE = 'assistant-chat.json'

function settingsFile(): string {
  return join(getAppEnvironment().getPath('userData'), FILE)
}

/** The settings as this process last read or wrote them. Orca is the only writer, so the file is read once,
 *  at first use, and every later read (the RPC guard asks on each call) is a copy of this. */
let held: { file: string; saved: boolean; settings: AssistantChatSettings } | null = null

/** Forgets the held settings, so the next read goes to the file (a test that edits the file itself). */
export function forgetHeldAssistantSettings(): void {
  held = null
}

function heldSettings(): NonNullable<typeof held> {
  const file = settingsFile()
  if (held?.file !== file) {
    let saved = false
    let settings = assistantChatSettings(null)
    try {
      saved = existsSync(file)
      settings = assistantChatSettings(JSON.parse(readFileSync(file, 'utf8')))
    } catch {
      // Absent or unreadable: off, with the default limit.
    }
    held = { file, saved, settings }
  }
  return held
}

/** Reads the file without blocking, for the pass that runs before the chat host is up. Throws where
 *  the file is there and cannot be read, so nothing is decided on a guess. */
export async function loadAssistantSettings(): Promise<AssistantChatSettings> {
  const file = settingsFile()
  if (held?.file !== file) {
    let saved = false
    let settings = assistantChatSettings(null)
    try {
      settings = assistantChatSettings(JSON.parse(await fsp.readFile(file, 'utf8')))
      saved = true
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
        throw error
      }
    }
    held = { file, saved, settings }
  }
  return structuredClone(held.settings)
}

/** Whether the owner ever touched the Assistant's switch or limit: the file exists from then on. */
export function assistantSettingsEverSaved(): boolean {
  try {
    return heldSettings().saved
  } catch {
    return false
  }
}

export function readAssistantSettings(): AssistantChatSettings {
  try {
    return structuredClone(heldSettings().settings)
  } catch {
    return assistantChatSettings(null)
  }
}

/** `holdJobs` as last read, without touching the disk. Whoever asks has asked `assistantInUse` first,
 *  which reads the file. */
export function assistantJobsHeld(): boolean {
  return held?.settings.holdJobs === true
}

export function writeAssistantSettings(
  change: Partial<AssistantChatSettings>
): AssistantChatSettings {
  const next = assistantChatSettings({ ...readAssistantSettings(), ...change })
  const file = settingsFile()
  held = { file, saved: true, settings: structuredClone(next) }
  mkdirSync(join(file, '..'), { recursive: true })
  const temporary = `${file}.${process.pid}.tmp`
  writeFileSync(temporary, `${JSON.stringify(next)}\n`, 'utf8')
  renameSync(temporary, file)
  return next
}
