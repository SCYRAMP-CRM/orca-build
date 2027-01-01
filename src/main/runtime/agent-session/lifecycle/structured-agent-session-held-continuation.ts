// A chat the restart could not continue because nobody was signed in yet is held, not dropped: it is
// asked again once a sign-in can be used, also after another restart in between.

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AgentJournalMessageItem } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import {
  AGENT_SESSION_RESTART_CONTINUATION_MESSAGE,
  AGENT_SESSION_RESTART_WORK_CONTINUATION_MESSAGE
} from '../../../../shared/agent-session/lifecycle/stopping/agent-session-restart-continuation'
import { SUBSCRIPTION_FAILURE_COPY } from '../../../../shared/agent-session/failures/agent-session-subscription-failure-copy'
import { AGENT_SESSION_TURN_NOTICE_PRESENTATION } from '../../../../shared/agent-session/journal/agent-session-turn-notice'
import { writeStructuredAgentSessionOrcaNote } from '../../../native-chat/agent-session-wire/structured-agent-session-orca-note'
import type { StructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/host/structured-agent-session-host'
import { getLocalEntry } from '../../rpc/transports/websocket/local-entry/local-entry-instance'
import type { StructuredAgentSessionContinuationOutcome } from '../../../native-chat/agent-session-wire/recovery/structured-agent-session-restart-continuation'

const HELD_FILE = 'held-restart-continuations.json'
/** A day-old cut is no longer continued on its own, the rule the restart offers already follow. */
const HELD_FOR_AT_MOST_MS = 24 * 60 * 60_000
/** Looks soon after a chat is held, then less often while nobody signs in. */
const LOOK_FIRST_AFTER_MS = 15_000
const LOOK_AT_LEAST_EVERY_MS = 60_000
/** Each refused attempt leaves a note in the chat, so a sign-in that is refused again is asked less. */
const PAUSE_AFTER_REFUSAL_MS = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000]

export function isSignedOutRefusal(outcome: StructuredAgentSessionContinuationOutcome): boolean {
  if (outcome.outcome !== 'refused') {
    return false
  }
  const told = JSON.stringify(outcome)
  return (
    told.includes('subscriptionSignedOut') ||
    told.includes(SUBSCRIPTION_FAILURE_COPY.subscriptionSignedOut)
  )
}

export type HeldRestartContinuationDeps = {
  stateDirectory: string
  signedIn: () => Promise<boolean>
  /** False once continuing work after a restart is switched off. */
  wanted: () => boolean
  continueChats: (
    sessionIds: string[]
  ) => Promise<readonly StructuredAgentSessionContinuationOutcome[]>
  /** Moves on each time an agent is started for the chat, by Orca or by the owner. */
  startsOf: (sessionId: string) => number
  /** Puts the line in the chat that says its work was not carried on. */
  tellNotCarriedOn: (sessionId: string) => Promise<void>
  now?: () => number
  everyMs?: number
}

/** Said in the chat when a held continuation is given up, so it never just disappears. */
export const HELD_NOT_CARRIED_ON_TEXT =
  'Orca restarted and did not carry on the work above. Send a message if you still want it done.'

type Held = { heldAt: number; starts: number }

export class HeldRestartContinuations {
  private readonly held = new Map<string, Held>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private waitMs = LOOK_FIRST_AFTER_MS
  /** Moves on at every stop, so a look under way does not arm the next one. */
  private stops = 0
  private saved = ''
  private looking = false
  private refusals = 0
  private notBefore = 0
  private readonly now: () => number
  /** Settles once what an earlier run held has been read. */
  readonly loaded: Promise<void>
  private saving: Promise<void> = Promise.resolve()

  constructor(private readonly deps: HeldRestartContinuationDeps) {
    this.now = deps.now ?? Date.now
    this.loaded = readHeld(deps.stateDirectory).then((entries) => {
      for (const [sessionId, entry] of entries) {
        this.held.set(sessionId, entry)
      }
      this.saved = JSON.stringify(Object.fromEntries(this.held))
      this.arm()
    })
  }

  get sessionIds(): string[] {
    return [...this.held.keys()]
  }

  async hold(sessionIds: readonly string[]): Promise<void> {
    await this.loaded
    for (const sessionId of sessionIds) {
      this.held.set(sessionId, {
        heldAt: this.held.get(sessionId)?.heldAt ?? this.now(),
        starts: this.deps.startsOf(sessionId)
      })
    }
    this.stop()
    this.waitMs = LOOK_FIRST_AFTER_MS
    this.arm()
    await this.save()
  }

  stop(): void {
    this.stops += 1
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  async look(): Promise<void> {
    if (this.looking) {
      return
    }
    this.looking = true
    try {
      await this.loaded
      const now = this.now()
      const wanted = this.deps.wanted()
      for (const [sessionId, { heldAt }] of this.held) {
        // Switched off since it was held: told now, never silently forgotten.
        if (!wanted || now - heldAt > HELD_FOR_AT_MOST_MS) {
          await this.giveUp(sessionId)
        }
      }
      if (wanted && this.held.size > 0 && now >= this.notBefore && (await this.deps.signedIn())) {
        await this.continueHeld(now)
      }
      await this.save()
      if (this.held.size === 0) {
        this.stop()
      }
    } catch (error) {
      console.warn('[agent-session] continuing held chats failed', error)
    } finally {
      this.looking = false
    }
  }

  private async continueHeld(now: number): Promise<void> {
    const asked = [...this.held.keys()]
    const outcomes = await this.deps.continueChats(asked)
    const stillSignedOut = new Set(outcomes.filter(isSignedOutRefusal).map((o) => o.sessionId))
    const answered = new Set(outcomes.map((outcome) => outcome.sessionId))
    for (const sessionId of asked) {
      const entry = this.held.get(sessionId)!
      if (stillSignedOut.has(sessionId)) {
        // This attempt's own start is not someone else's.
        this.held.set(sessionId, { ...entry, starts: this.deps.startsOf(sessionId) })
      } else if (answered.has(sessionId)) {
        // Continued, or refused for another reason, which the chat already says.
        this.held.delete(sessionId)
      } else {
        await this.giveUp(sessionId)
      }
    }
    if (stillSignedOut.size > 0) {
      const last = PAUSE_AFTER_REFUSAL_MS.length - 1
      this.notBefore = now + PAUSE_AFTER_REFUSAL_MS[Math.min(this.refusals, last)]!
      this.refusals += 1
    } else {
      this.refusals = 0
    }
  }

  /** Silent only where an agent was started for the chat since: somebody took it up. */
  private async giveUp(sessionId: string): Promise<void> {
    try {
      if (this.deps.startsOf(sessionId) === this.held.get(sessionId)?.starts) {
        await this.deps.tellNotCarriedOn(sessionId)
      }
      this.held.delete(sessionId)
    } catch (error) {
      // Kept, and told at the next look.
      console.warn('[agent-session] a chat was not told its work was dropped', error)
    }
  }

  private arm(): void {
    if (this.timer || this.held.size === 0) {
      return
    }
    const stops = this.stops
    this.timer = setTimeout(() => {
      this.timer = null
      void this.look().then(() => {
        if (stops === this.stops) {
          this.arm()
        }
      })
    }, this.deps.everyMs ?? this.waitMs)
    this.timer.unref?.()
    this.waitMs = Math.min(this.waitMs * 2, LOOK_AT_LEAST_EVERY_MS)
  }

  /** One write at a time: two would share the temporary file. */
  private save(): Promise<void> {
    this.saving = this.saving.then(() => this.write())
    return this.saving
  }

  private async write(): Promise<void> {
    const path = join(this.deps.stateDirectory, HELD_FILE)
    const text = JSON.stringify(Object.fromEntries(this.held))
    if (text === this.saved) {
      return
    }
    try {
      if (this.held.size === 0) {
        await rm(path, { force: true })
      } else {
        await mkdir(this.deps.stateDirectory, { recursive: true })
        await writeFile(`${path}.tmp`, text, { mode: 0o600 })
        await rename(`${path}.tmp`, path)
      }
      this.saved = text
    } catch (error) {
      console.warn('[agent-session] could not record held chats', error)
    }
  }
}

const holds = new Map<string, HeldRestartContinuations>()

/** A held chat's carry-on message is the hold's to send again: sent by another retry too, the chat is asked twice. */
export async function isHeldRestartCarryOn(
  stateDirectory: () => string,
  sessionId: string,
  body: AgentJournalMessageItem
): Promise<boolean> {
  const first = body.blocks[0]
  if (
    first?.type !== 'text' ||
    !(
      first.text.startsWith(AGENT_SESSION_RESTART_CONTINUATION_MESSAGE) ||
      first.text.startsWith(AGENT_SESSION_RESTART_WORK_CONTINUATION_MESSAGE)
    )
  ) {
    return false
  }
  // Asked before this start has made its hold, the record the last run left answers.
  const directory = stateDirectory()
  const hold = holds.get(directory)
  await hold?.loaded
  const held = hold?.sessionIds ?? (await readHeld(directory)).map(([id]) => id)
  return held.includes(sessionId)
}

/** One hold per chat store: two would each send the continuation. */
export function heldRestartContinuationsFor(
  deps: HeldRestartContinuationDeps
): HeldRestartContinuations {
  const existing = holds.get(deps.stateDirectory)
  if (existing) {
    return existing
  }
  const created = new HeldRestartContinuations(deps)
  holds.set(deps.stateDirectory, created)
  return created
}

function tellNotCarriedOn(host: StructuredAgentSessionHost, sessionId: string): Promise<void> {
  const record = host.deps.store.getRecord(sessionId)
  // A chat that is gone has nothing left to say it in.
  return record
    ? writeStructuredAgentSessionOrcaNote(
        host,
        sessionId,
        `restart-not-carried-on:${record.lease.runtimeFence}`,
        {
          kind: 'status',
          text: HELD_NOT_CARRIED_ON_TEXT,
          tone: 'notice',
          presentation: AGENT_SESSION_TURN_NOTICE_PRESENTATION
        }
      )
    : Promise.resolve()
}

/** The running server's hold: signed in means the owner has a credential to start agents with. */
export function heldRestartContinuationsOfHost(
  host: StructuredAgentSessionHost,
  owner: Parameters<StructuredAgentSessionHost['restartResume']['continueAfterRestart']>[1],
  wanted: () => boolean
): HeldRestartContinuations {
  return heldRestartContinuationsFor({
    wanted,
    stateDirectory: host.deps.journalDatabase.stateDirectory,
    signedIn: async () => Boolean((await getLocalEntry()?.ownerCrmState())?.credential ?? null),
    startsOf: (sessionId) => host.deps.store.getRecord(sessionId)?.lease.runtimeFence ?? 0,
    tellNotCarriedOn: (sessionId) => tellNotCarriedOn(host, sessionId),
    continueChats: async (sessionIds) =>
      (await host.restartResume.continueAfterRestart(sessionIds, owner)).continued
  })
}

function isHeld(value: unknown): value is Held {
  return (
    typeof value === 'object' &&
    value !== null &&
    'heldAt' in value &&
    typeof value.heldAt === 'number' &&
    'starts' in value &&
    typeof value.starts === 'number'
  )
}

async function readHeld(stateDirectory: string): Promise<[string, Held][]> {
  try {
    const value: unknown = JSON.parse(await readFile(join(stateDirectory, HELD_FILE), 'utf8'))
    return Object.entries(value ?? {}).filter((entry): entry is [string, Held] => isHeld(entry[1]))
  } catch {
    return []
  }
}
