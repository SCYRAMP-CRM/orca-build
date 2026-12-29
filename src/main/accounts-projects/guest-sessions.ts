// The sign-ins of people who were given a setup. Kept in this process's memory only: never written to disk, gone at a restart.
// A cookie holds a random token; only its hash is kept here. A session ends at the time below or at sign-out.
import { createHash, randomBytes } from 'node:crypto'

export const GUEST_SESSION_MS = 8 * 60 * 60 * 1000
const MAX_SESSIONS = 200
const WINDOW_MS = 10 * 60 * 1000
/** Wrong tries for one account from one source (a person who mistypes locks only themselves, from that place). */
const MAX_FAILS_PER_NAME_AND_SOURCE = 5
/** Wrong tries for one account from anywhere: higher, so that guessing from many places is still stopped. */
const MAX_FAILS_PER_NAME = 15
/** Tries from one source, whatever the names. */
const MAX_TRIES_PER_SOURCE_PER_MINUTE = 20
/** Tries from everywhere together: high, so one place cannot reach it alone. */
const MAX_TRIES_PER_MINUTE = 60
const MAX_TRACKED = 500

export type GuestSession = { personId: string; personName: string; expiresAt: number }

const hash = (token: string): string => createHash('sha256').update(token).digest('hex')

export function createGuestSessions(
  now: () => number = Date.now,
  ttlMs: number = GUEST_SESSION_MS
) {
  const sessions = new Map<string, GuestSession>()
  const fails = new Map<string, number[]>()
  const failsByName = new Map<string, number[]>()
  const triesBySource = new Map<string, number[]>()
  const tries: number[] = []
  const recentOf = (map: Map<string, number[]>, key: string, since: number): number[] => {
    const recent = (map.get(key) ?? []).filter((time) => time > since)
    map.set(key, recent)
    return recent
  }
  const remember = (map: Map<string, number[]>, key: string, at: number): void => {
    map.set(key, [...(map.get(key) ?? []), at])
    if (map.size > MAX_TRACKED) {
      for (const [other, times] of map) {
        if (times.every((time) => time <= at - WINDOW_MS)) {
          map.delete(other)
        }
      }
    }
  }

  const purge = (): void => {
    const at = now()
    for (const [key, session] of sessions) {
      if (session.expiresAt <= at) {
        sessions.delete(key)
      }
    }
  }

  return {
    create(person: { personId: string; personName: string }): {
      token: string
      session: GuestSession
    } {
      purge()
      if (sessions.size >= MAX_SESSIONS) {
        const oldest = [...sessions.entries()].sort((a, b) => a[1].expiresAt - b[1].expiresAt)[0]
        if (oldest) {
          sessions.delete(oldest[0])
        }
      }
      const token = randomBytes(32).toString('base64url')
      const session = { ...person, expiresAt: now() + ttlMs }
      sessions.set(hash(token), session)
      return { token, session }
    },
    get(token: string | null): GuestSession | null {
      if (!token || token.length > 100) {
        return null
      }
      const session = sessions.get(hash(token))
      if (!session) {
        return null
      }
      if (session.expiresAt <= now()) {
        sessions.delete(hash(token))
        return null
      }
      return session
    },
    end(token: string | null): void {
      if (token) {
        sessions.delete(hash(token))
      }
    },
    endAll(): void {
      sessions.clear()
    },
    /**
     * False when this sign-in attempt must wait: too many wrong tries for this account from this source, too many for the account
     * from anywhere (a higher number), too many tries from this source, or too many tries at all. One person's wrong tries from
     * their own place therefore never lock another person, nor the same person from another place.
     */
    mayTry(username: string, source: string): boolean {
      const at = now()
      while (tries.length > 0 && tries[0] < at - 60_000) {
        tries.shift()
      }
      const name = username.toLowerCase()
      if (
        tries.length >= MAX_TRIES_PER_MINUTE ||
        recentOf(fails, `${name}\n${source}`, at - WINDOW_MS).length >=
          MAX_FAILS_PER_NAME_AND_SOURCE ||
        recentOf(failsByName, name, at - WINDOW_MS).length >= MAX_FAILS_PER_NAME ||
        recentOf(triesBySource, source, at - 60_000).length >= MAX_TRIES_PER_SOURCE_PER_MINUTE
      ) {
        return false
      }
      tries.push(at)
      remember(triesBySource, source, at)
      return true
    },
    failed(username: string, source: string): void {
      const name = username.toLowerCase()
      remember(fails, `${name}\n${source}`, now())
      remember(failsByName, name, now())
    },
    /** A good sign-in forgets this source's wrong tries for the account; the account's own total ages out by itself. */
    succeeded(username: string, source: string): void {
      fails.delete(`${username.toLowerCase()}\n${source}`)
    }
  }
}

export type GuestSessions = ReturnType<typeof createGuestSessions>
