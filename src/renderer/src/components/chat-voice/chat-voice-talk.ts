// One turn with Listen and Done (item 350). This is the whole of what the press does, with no screen and no network in it, so every
// state can be checked: a tap opens, the next tap sends; holding and letting go sends; a cancel drops; anything that is not a
// deliberate release (a lost touch, a hidden page, a call, a dropped connection, a move to another chat, a change of mode) ends with
// nothing sent. Whether that also closes the microphone is not decided here: `mic` only says whether a turn needs it (chat-voice-mic.ts).

/** A press shorter than this is a tap (the microphone stays open); a longer one is a hold (letting go sends). */
export const HOLD_MS = 350
/** The microphone stays open this long after the owner lets go, so the last word is not cut. */
export const TAIL_MS = 250
/** The service's word that a button turn opened or closed is not taken as news this soon after the owner's own press (it is the echo of it). */
export const ECHO_MS = 1500
/** A microphone left open this long is closed and dropped. */
export const MAX_OPEN_MS = 5 * 60_000

export type TalkEnd = 'sent' | 'cancelled'
export type TalkLostReason =
  | 'touch'
  | 'hidden'
  | 'microphone'
  | 'connection'
  | 'moved'
  | 'mode'
  | 'long'
  | 'ended'

export type TalkDeps = {
  /** A turn needs the microphone (true) or no longer does (false). In Normal it is open anyway. */
  mic(open: boolean): void
  tone(kind: 'start' | 'stop'): void
  /** What the service is told: the turn begins, is over, or is dropped. */
  tell(message: 'ptt_start' | 'ptt_end' | 'ptt_cancel'): void
  /** Called whenever what the screen shows changes. */
  changed(state: { listening: boolean; note: TalkLostReason | null }): void
  now(): number
  later(run: () => void, ms: number): unknown
  clear(timer: unknown): void
}

export type Talk = {
  readonly listening: boolean
  /** A pointer went down on the button. */
  down(): void
  /** The same pointer went up. */
  up(): void
  /** The pointer was lost (touch cancelled, capture lost, the button went away) before it went up. */
  lostPointer(): void
  /** A key or a click with no pointer: the same as a tap. */
  tap(): void
  /** The owner's cancel: drops what was said. */
  cancel(reason?: TalkLostReason | null): void
  /** The service says a turn opened or closed by itself (the owner's spoken listen and done): shown like a press, nothing sent back. */
  remote(open: boolean, by: 'button' | 'voice', ended: 'done' | 'cancel' | null): void
  /** The end of the call: the microphone is closed and nothing is sent. */
  dispose(): void
}

export function createTalk(deps: TalkDeps): Talk {
  let listening = false
  // The microphone is open from the press until the tail after the release has passed.
  let open = false
  let gesture: 'none' | 'maybe-hold' | 'stop-tap' = 'none'
  let downAt = 0
  let tail: unknown = null
  let longTimer: unknown = null
  let note: TalkLostReason | null = null
  // When the owner last pressed: the service's echo of a press is not news.
  let pressedAt = -Infinity

  const show = () => deps.changed({ listening, note })
  const clearTimers = () => {
    if (tail !== null) {
      deps.clear(tail)
      tail = null
    }
    if (longTimer !== null) {
      deps.clear(longTimer)
      longTimer = null
    }
  }
  const begin = () => {
    if (!open) {
      open = true
      deps.mic(true)
      deps.tone('start')
      deps.tell('ptt_start')
    }
    listening = true
    note = null
    if (longTimer === null) {
      longTimer = deps.later(() => {
        longTimer = null
        cancel('long')
      }, MAX_OPEN_MS)
    }
    show()
  }
  const send = () => {
    if (!listening) {
      return
    }
    listening = false
    show()
    // The last words may still be on their way out of the microphone.
    tail = deps.later(() => {
      tail = null
      open = false
      if (longTimer !== null) {
        deps.clear(longTimer)
        longTimer = null
      }
      deps.mic(false)
      deps.tone('stop')
      deps.tell('ptt_end')
    }, TAIL_MS)
  }
  const cancel = (reason: TalkLostReason | null = null) => {
    gesture = 'none'
    if (!open && !listening) {
      return
    }
    clearTimers()
    const wasOpen = open
    open = false
    listening = false
    note = reason
    deps.mic(false)
    if (wasOpen) {
      deps.tone('stop')
      deps.tell('ptt_cancel')
    }
    show()
  }

  return {
    get listening() {
      return listening
    },
    down() {
      pressedAt = deps.now()
      if (listening) {
        gesture = 'stop-tap'
        return
      }
      if (tail !== null) {
        // Pressed again before the tail ran out: the same sentence goes on.
        deps.clear(tail)
        tail = null
      }
      gesture = 'maybe-hold'
      downAt = deps.now()
      begin()
    },
    up() {
      pressedAt = deps.now()
      const was = gesture
      gesture = 'none'
      if (was === 'stop-tap') {
        send()
      } else if (was === 'maybe-hold' && deps.now() - downAt >= HOLD_MS) {
        send()
      }
      // A short press is a tap: the microphone stays open for the next tap.
    },
    lostPointer() {
      if (gesture === 'maybe-hold') {
        cancel('touch')
      }
      gesture = 'none'
    },
    tap() {
      pressedAt = deps.now()
      if (listening) {
        send()
      } else {
        gesture = 'none'
        if (tail !== null) {
          deps.clear(tail)
          tail = null
        }
        begin()
      }
    },
    cancel(reason) {
      pressedAt = deps.now()
      cancel(reason)
    },
    remote(isOpen, by, ended) {
      if (by === 'button' && deps.now() - pressedAt < ECHO_MS) {
        return
      }
      if (isOpen) {
        if (listening) {
          return
        }
        open = true
        listening = true
        note = null
        deps.mic(true)
        deps.tone('start')
        if (longTimer === null) {
          longTimer = deps.later(() => {
            longTimer = null
            cancel('long')
          }, MAX_OPEN_MS)
        }
      } else {
        if (!listening && !open) {
          return
        }
        clearTimers()
        open = false
        listening = false
        note = ended === 'cancel' ? 'ended' : null
        deps.mic(false)
        deps.tone('stop')
      }
      show()
    },
    dispose() {
      gesture = 'none'
      clearTimers()
      if (open) {
        deps.mic(false)
      }
      open = false
      listening = false
    }
  }
}
