import { join } from 'node:path'
import { ORCA_AGENT_SESSION_ID_ENV } from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { AGENT_MEMORY_HELPER_FILENAME } from '../../shared/agent-memory-guard/agent-memory-helper-files'
import { getAppEnvironment, hasAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { createAgentMemoryHelper, type AgentMemoryHelper } from './agent-memory-helper'
import { readAgentMemorySettings } from './agent-memory-settings'

const log = (message: string): void => console.warn(`[memory-guard] ${message}`)
let helper: AgentMemoryHelper | null = null
let toldLimitsAreNotBuilt = false
let chatStarted: (() => void) | null = null

/** One listener: the record of what the chats have running looks again at once. */
export function onChatProgramStarted(listener: () => void): void {
  chatStarted = listener
}

/** Names a chat's just-started program to the guard. The program itself is started and left as before. */
export async function watchChatProgram(
  env: NodeJS.ProcessEnv | undefined,
  pid: number | undefined,
  platform: NodeJS.Platform = process.platform
): Promise<void> {
  const chatId = env?.[ORCA_AGENT_SESSION_ID_ENV]
  if (chatId && pid !== undefined) {
    chatStarted?.()
  }
  if (platform !== 'win32' || !chatId || pid === undefined || !hasAppEnvironment()) {
    return
  }
  try {
    const app = getAppEnvironment()
    const dataDir = app.getPath('userData')
    // Read at every start, so the off switch holds from the next chat on.
    const settings = await readAgentMemorySettings(dataDir, log)
    if (!settings.enabled) {
      helper?.stop()
      helper = null
      return
    }
    if (settings.enforce && !toldLimitsAreNotBuilt) {
      toldLimitsAreNotBuilt = true
      log('limits are not built; the guard only records')
    }
    const sizes = { perChatGb: settings.perJobGb, totalGb: settings.totalGb }
    helper ??= createAgentMemoryHelper({
      helperPath: join(app.getAppPath(), AGENT_MEMORY_HELPER_FILENAME),
      dataDir,
      serverPid: process.pid,
      sizes,
      log
    })
    helper.setSizes(sizes)
    helper.track(chatId, pid)
  } catch (error) {
    log(`the memory guard is unavailable: ${String(error)}`)
  }
}
