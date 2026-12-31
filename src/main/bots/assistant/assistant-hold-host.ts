// What the hold needs from this computer: the folders that are live, the folder Orca made for the
// worker, the owner's bots, and plain reads of a script or a link. Built fresh for each call.
import { promises as fsp } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { Bot } from '../../../shared/bot-types'
import { isLeadBotName } from '../../../shared/bots/bot-assistant'
import { botHomeOfSession } from '../../../shared/bots/bot-home-of'
import {
  type AssistantHoldHost,
  type SessionHold,
  sessionHold
} from '../../claude/claude-assistant-hold-options'
import { createChatOrcaSessionIdResolver } from '../../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id'
import type { OrchestrationDb } from '../../runtime/orchestration/db/orchestration-db'
import { assistantJobsHeld, readAssistantSettings } from '../bot-assistant-settings'
import { assistantInUse, assistantTreeContext } from './assistant-context'
import {
  addJobFolders,
  assistantFullAccess,
  loadAssistantFullAccess,
  readJobFolders
} from './assistant-full-access'
import { isAssistantTurn } from './assistant-instance-turn'
import { isInside, normalizePath } from '../../../shared/bots/assistant-hold/paths'
import { type AssistantRole, assistantRole, isAssistantSpawned } from './assistant-tree'

/** Chats whose running agent was launched with the hold, and chats that must be relaunched to get it
 *  before their first job (the agent is restarted before its next turn, its conversation kept). */
const launchedWithHold = new Set<string>()
const restartWanted = new Set<string>()

/** Whether this chat's running agent has the hold. */
export function launchedWithAssistantHold(sessionId: string): boolean {
  return launchedWithHold.has(sessionId)
}

/** A chat is about to get a job: if it was launched without the hold, ask for a relaunch. Returns
 *  whether the chat already has the hold. */
export function requireHoldBeforeJob(sessionId: string): boolean {
  if (launchedWithHold.has(sessionId)) {
    return true
  }
  restartWanted.add(sessionId)
  return false
}

/** `launchTools.outdated` asks this: true makes Orca restart the agent before its next turn. */
export function holdRestartWanted(sessionId: string): boolean {
  return restartWanted.has(sessionId)
}

type RuntimeForHold = {
  bots: { list(): readonly Bot[] }
  getOrchestrationDb(): OrchestrationDb
}

/** Folders that are live whatever the owner lists: Orca's own data and program, keys and agent
 *  settings, startup, Windows and program folders. */
export function builtInLivePlaces(): string[] {
  const home = homedir()
  const places = [
    join(home, '.ssh'),
    join(home, '.claude'),
    join(home, '.codex'),
    process.env.SystemRoot ?? 'C:\\Windows',
    process.env.ProgramFiles ?? 'C:\\Program Files',
    process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
    process.env.ProgramW6432 ?? ''
  ]
  if (process.env.APPDATA) {
    places.push(
      join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')
    )
  }
  try {
    const env = getAppEnvironment()
    places.push(env.getPath('userData'), env.getAppPath(), dirname(env.getPath('exe')))
  } catch {
    // No app environment (a test): the fixed places stand.
  }
  return places.filter((place) => place.length > 0)
}

/** Whether a folder lies inside one of the listed folders (case and slash blind, `..` resolved). */
export function insideAnyFolder(folder: string, listed: readonly string[]): boolean {
  const here = normalizePath(folder, folder)
  return listed.some((entry) => isInside(here, normalizePath(entry, entry)))
}

/** The hold of a chat inside a test folder: a tree worker for the hold only (ask mode, hook that must
 *  not fail open, owner-only questions). No part of the Assistant is on for anything else. */
async function testHoldFor(
  runtime: RuntimeForHold,
  sessionId: string,
  launchFolder: () => Promise<string>,
  folders: readonly string[]
): Promise<SessionHold | null> {
  let folder: string
  try {
    folder = await launchFolder()
  } catch {
    return null
  }
  if (!insideAnyFolder(folder, folders)) {
    return null
  }
  launchedWithHold.add(sessionId)
  const host: AssistantHoldHost = {
    roleOf: () => 'worker',
    isAssistantTurn: () => false,
    facts: () => ({
      // Nothing is "its own": a delete in the test folder asks too, which is what the test shows.
      ownFolders: [],
      livePlaces: [...builtInLivePlaces(), ...readAssistantSettings().livePlaces],
      ownBots: runtime.bots
        .list()
        .filter((bot) => !bot.shareViewer)
        .map((bot) => bot.name.trim().toLowerCase())
    })
  }
  return sessionHold(sessionId, host, true)
}

/** Claude's own scratch folders for this session, one under each project folder of its temp. */
async function scratchFolders(claudeSessionId: string): Promise<string[]> {
  if (!/^[\w-]+$/.test(claudeSessionId)) {
    return []
  }
  try {
    const root = join(tmpdir(), 'claude')
    const folders = (await fsp.readdir(root)).map((project) => join(root, project, claudeSessionId))
    const there = await Promise.all(
      folders.map((folder) =>
        fsp.stat(folder).then(
          () => true,
          () => false
        )
      )
    )
    return folders.filter((_, index) => there[index])
  } catch {
    return []
  }
}

/** The temp variables a job's programs start with: Orca's own, which they inherit. Git Bash sets
 *  TMPDIR to TMP when there is none. */
function jobTempDirs(): { temp: string; tmp: string; tmpdir: string } {
  const temp = process.env.TEMP || tmpdir()
  const tmp = process.env.TMP || temp
  return { temp, tmp, tmpdir: process.env.TMPDIR || tmp }
}

/** The chat's role as far as the check goes: with `holdJobs` off, what the Assistant started itself
 *  has none, so it runs like any other chat of its own access mode. */
function heldRole(
  tree: ReturnType<typeof assistantTreeContext>,
  sessionId: string
): AssistantRole | null {
  return !assistantJobsHeld() && isAssistantSpawned(tree, sessionId)
    ? null
    : assistantRole(tree, sessionId)
}

function holdHost(runtime: RuntimeForHold): AssistantHoldHost {
  const treeNow = (): ReturnType<typeof assistantTreeContext> => assistantTreeContext(runtime)
  return {
    roleOf: (sessionId) => heldRole(treeNow(), sessionId),
    isAssistantTurn,
    madeFolders: (sessionId, folders) => {
      const dispatch = treeNow().reader.dispatchOfSession(sessionId)
      if (dispatch) {
        void addJobFolders(dispatch.id, folders)
      }
    },
    scratchFolders,
    facts: (sessionId) => {
      const dispatch = treeNow().reader.dispatchOfSession(sessionId)
      const fullAccess = assistantFullAccess(runtime)
      return {
        fullAccess,
        tempDirs: jobTempDirs(),
        ownFolders: [
          ...(dispatch ? [join(tmpdir(), `orca-worker-${dispatch.id}`)] : []),
          ...(fullAccess && dispatch ? readJobFolders(dispatch.id) : [])
        ],
        livePlaces: [...builtInLivePlaces(), ...readAssistantSettings().livePlaces],
        ownBots: runtime.bots
          .list()
          .filter((bot) => !bot.shareViewer)
          .map((bot) => bot.name.trim().toLowerCase())
      }
    }
  }
}

/** The hold for a chat about to launch, or null. A tree worker always has one (and its hook must not
 *  fail open); a Lead Bot Home chat has one while the Assistant is on, because it may become an
 *  instance later; the hook decides at each call. A switch turned off leaves running workers held. */
export async function assistantSessionHold(
  runtime: RuntimeForHold,
  sessionId: string,
  launchFolder: () => Promise<string> = () => Promise.reject(new Error('no launch folder'))
): Promise<SessionHold | null> {
  // Never turned on: no chat is touched.
  if (!assistantInUse(runtime)) {
    return null
  }
  await loadAssistantFullAccess()
  // The real test: a chat started inside a folder named in the settings is held like a tree worker.
  const testFolders = readAssistantSettings().holdTestFolders
  if (testFolders.length > 0) {
    const test = await testHoldFor(runtime, sessionId, launchFolder, testFolders)
    if (test) {
      return test
    }
  }
  let role: AssistantRole | null = null
  try {
    const tree = assistantTreeContext(runtime)
    if (!assistantJobsHeld() && isAssistantSpawned(tree, sessionId)) {
      return null
    }
    role = assistantRole(tree, sessionId)
  } catch {
    // A tree that cannot be read: the chat gets no hold here; a worker's launch is refused by the start gate.
    return null
  }
  const held = (atLaunchWorker: boolean): SessionHold => {
    launchedWithHold.add(sessionId)
    restartWanted.delete(sessionId)
    return sessionHold(sessionId, holdHost(runtime), atLaunchWorker)
  }
  if (role === 'worker' || role === 'instance') {
    return held(role === 'worker')
  }
  if (role === 'assistant' || !readAssistantSettings().enabled) {
    return null
  }
  const lead = runtime.bots.list().find((bot) => !bot.shareViewer && isLeadBotName(bot.name))
  const canonical = createChatOrcaSessionIdResolver()
  return lead && botHomeOfSession(lead, sessionId, canonical) !== null ? held(false) : null
}
