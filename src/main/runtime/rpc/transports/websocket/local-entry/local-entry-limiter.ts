// Why: the CRM's own sign-in limits are off in production, and this computer is the one that gets guessed at.
// An attempt is counted when it STARTS, so a burst of parallel requests cannot all pass before the first answer.
// One account that is guessed at is locked for a while; guessing at many made-up names only slows every sign-in
// (up to MAX_DELAY_MS, and a slow attempt holds no slot) and never locks the real owner out. Browsers that are
// already signed in are not involved. Cost stays constant however many wrong tries arrive: the overall count is a
// ring of one-minute slices, names are capped, and expired names are swept at most once a minute.
export type Attempt = { fail(): void; succeed(): void; release(): void }

export type AttemptVerdict =
  | { allowed: true; delayMs: number; attempt: Attempt }
  | { allowed: false; retryAfterSeconds: number; busy?: boolean }

type Rule = { max: number; windowMs: number }
type Entry = { fails: number[]; inFlight: number }

const FREE_FAILURES = 10
const STEP_DELAY_MS = 100
const MAX_DELAY_MS = 2000
const SLICE_MS = 60_000
export const MAX_NAMES = 200_000
const MAX_LANE_NAMES = 16

class DoorLimiter {
  private readonly names = new Map<string, Entry>()
  /** Names that have signed in as the owner before: their own places, outside the table that a flood can fill. */
  private readonly lane = new Map<string, Entry>()
  private readonly slices: number[]
  private head = 0
  private lastSweep = 0

  constructor(
    private readonly perAccount: Rule = { max: 5, windowMs: 15 * 60_000 },
    private readonly now: () => number = Date.now,
    overallWindowMs = 15 * 60_000,
    private readonly maxNames = MAX_NAMES
  ) {
    this.slices = Array.from({ length: Math.ceil(overallWindowMs / SLICE_MS) }, () => 0)
    this.head = Math.floor(this.now() / SLICE_MS)
  }

  private advance(): void {
    const minute = Math.floor(this.now() / SLICE_MS)
    for (let i = 0, n = Math.min(minute - this.head, this.slices.length); i < n; i += 1) {
      this.slices[(this.head + 1 + i) % this.slices.length] = 0
    }
    this.head = Math.max(this.head, minute)
  }

  private overall(): number {
    this.advance()
    return this.slices.reduce((sum, n) => sum + n, 0)
  }

  private recent(entry: Entry): number[] {
    const since = this.now() - this.perAccount.windowMs
    while (entry.fails.length > 0 && entry.fails[0] <= since) {
      entry.fails.shift()
    }
    return entry.fails
  }

  private sweep(): void {
    if (this.now() - this.lastSweep < SLICE_MS) {
      return
    }
    this.lastSweep = this.now()
    for (const table of [this.names, this.lane]) {
      for (const [key, entry] of table) {
        if (entry.inFlight === 0 && this.recent(entry).length === 0 && table === this.names) {
          table.delete(key)
        }
      }
    }
  }

  /** `lane`: the name has signed in as the owner before (local-entry-lane.ts). */
  begin(account: string, lane = false): AttemptVerdict {
    this.sweep()
    const key = account.trim().toLowerCase()
    const table = lane ? this.lane : this.names
    let entry = table.get(key)
    if (!entry) {
      // A name is never tried without a lock of its own: when every place is taken the new name is refused, and the
      // CRM is not asked. Nothing is dropped to make room (that would let a flood clear the owner's lock).
      if (table.size >= (lane ? MAX_LANE_NAMES : this.maxNames)) {
        return { allowed: false, retryAfterSeconds: 5, busy: true }
      }
      entry = { fails: [], inFlight: 0 }
      table.set(key, entry)
    }
    const fails = this.recent(entry)
    if (fails.length + entry.inFlight >= this.perAccount.max) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil(((fails[0] ?? this.now()) + this.perAccount.windowMs - this.now()) / 1000)
        )
      }
    }
    entry.inFlight += 1
    // The owner's name is not slowed by guesses at other names.
    const delayMs = lane
      ? 0
      : Math.min(Math.max(0, this.overall() - FREE_FAILURES) * STEP_DELAY_MS, MAX_DELAY_MS)
    let done = false
    const finish = (counted: boolean, clear = false): void => {
      if (done) {
        return
      }
      done = true
      entry.inFlight -= 1
      if (clear) {
        entry.fails.length = 0
      }
      if (counted) {
        entry.fails.push(this.now())
        if (entry.fails.length > this.perAccount.max) {
          entry.fails.shift()
        }
      }
      if (counted) {
        this.advance()
        this.slices[this.head % this.slices.length] += 1
      }
    }
    return {
      allowed: true,
      delayMs,
      attempt: {
        // A wrong password counts. A CRM that cannot be reached, or an answer that says nothing about the
        // password, does not, so an outage never locks the owner out.
        fail: () => finish(true),
        succeed: () => finish(false, true),
        release: () => finish(false)
      }
    }
  }
}

/** Where a sign-in came in: this computer itself, one listed name, or anything else. Each has its own counters. */
export const LOCAL_DOOR = 'local'
const OTHER_DOOR = 'other'
const MAX_DOORS = 8

/**
 * Wrong tries are counted per door, so strangers guessing on a listed name cannot lock or slow a sign-in made on the
 * computer itself, nor one on another listed name. The socket address cannot tell callers apart (Tailscale Serve and the
 * bridge connect from 127.0.0.1) and forwarding headers can be invented by a raw TCP forward, so neither is a key. A door is
 * only "local" for a truly local request, or a listed name from the settings list, never a name the caller chose.
 * Guesses per account name stay limited: five per door per window. There are at most MAX_DOORS (8) doors in all, 'local' and
 * 'other' among them (both always exist), so at most six listed names have a door of their own and the total is 40 per window;
 * a further name shares 'other'.
 */
export class SignInLimiter {
  private readonly doors = new Map<string, DoorLimiter>()
  constructor(
    private readonly perAccount: Rule = { max: 5, windowMs: 15 * 60_000 },
    private readonly now: () => number = Date.now,
    private readonly overallWindowMs = 15 * 60_000,
    private readonly maxNames = MAX_NAMES
  ) {
    // These two always have a place, whatever the listed names did before them.
    this.door(LOCAL_DOOR)
    this.door(OTHER_DOOR)
  }

  private door(name: string): DoorLimiter {
    const key = this.doors.has(name) || this.doors.size < MAX_DOORS ? name : OTHER_DOOR
    let door = this.doors.get(key)
    if (!door) {
      door = new DoorLimiter(this.perAccount, this.now, this.overallWindowMs, this.maxNames)
      this.doors.set(key, door)
    }
    return door
  }

  /** `lane`: the name has signed in as the owner before (local-entry-lane.ts). */
  begin(account: string, lane = false, door: string = LOCAL_DOOR): AttemptVerdict {
    return this.door(door).begin(account, lane)
  }
}

/** At most `maxActive` calls to the CRM at once, a short queue behind them, and a refusal after that. The owner's lane has
 *  its own places on top (`laneActive`, `laneQueued`), so a full queue of other names never keeps the owner out. */
export class CrmCallGate {
  private active = 0
  private laneInUse = 0
  private readonly waiting: (() => void)[] = []
  private readonly laneWaiting: (() => void)[] = []

  constructor(
    private readonly maxActive = 8,
    private readonly maxQueued = 16,
    private readonly laneActive = 2,
    private readonly laneQueued = 4
  ) {}

  /** A release function, or null when the queue is full (answer "busy" and let the caller try again). */
  async acquire(lane = false): Promise<(() => void) | null> {
    const [inUse, queue, cap, queueCap] = lane
      ? [this.laneInUse, this.laneWaiting, this.laneActive, this.laneQueued]
      : [this.active, this.waiting, this.maxActive, this.maxQueued]
    if (inUse >= cap) {
      if (queue.length >= queueCap) {
        return null
      }
      await new Promise<void>((resolve) => queue.push(resolve))
    } else if (lane) {
      this.laneInUse += 1
    } else {
      this.active += 1
    }
    let released = false
    return () => {
      if (released) {
        return
      }
      released = true
      const next = queue.shift()
      if (next) {
        next()
      } else if (lane) {
        this.laneInUse -= 1
      } else {
        this.active -= 1
      }
    }
  }
}
