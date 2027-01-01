// The minute-by-minute look at every saved sign-in, which also gives a restored one the CRM's yes it can be used with.
import type { CrmClient, CrmIdentity } from './local-entry-crm'
import type { LocalEntryConfig } from './local-entry-http'
import type { SignInEndReason } from './local-entry-session-end'
import type { SessionStore, StoredSession } from './local-entry-store'

export function createSessionCheck(args: {
  config: () => Promise<LocalEntryConfig | null>
  store: () => SessionStore
  isOwner: (identity: CrmIdentity) => Promise<boolean>
  endSession: (hash: string, why: SignInEndReason) => Promise<void>
  holdSession: (hash: string) => Promise<void>
  noteUsableAgain: () => void
  crm: (url: string) => CrmClient
  now: () => number
  /** When this process began: a restart is not time the CRM was out of reach. */
  startedAt: number
}) {
  const { store, isOwner, endSession, holdSession, noteUsableAgain } = args
  const { crm, now, startedAt } = args
  // Those a restart left waiting for the CRM's yes are asked first, newest first: chats hold only so long for it.
  const urgency = ({ hash, session }: { hash: string; session: StoredSession }): number =>
    session.restartUse && !store().confirmedSinceStart(hash) ? session.expiresAt : 0

  /** When each held sign-in was last tried, so that a look that gets no answer tries another one next. */
  const triedAt = new Map<string, number>()

  /** Ends sessions the CRM, the owner record or the clock no longer stands behind, and holds those it cannot be asked about. */
  return async function checkSessions(): Promise<void> {
    const cfg = await args.config()
    if (!cfg) {
      return
    }
    await store().ready
    // Held ones come last, the longest untried first.
    const rows = store()
      .all()
      .sort(
        (a, b) =>
          Number(a.session.held === true) - Number(b.session.held === true) ||
          (a.session.held
            ? (triedAt.get(a.hash) ?? 0) - (triedAt.get(b.hash) ?? 0) ||
              b.session.expiresAt - a.session.expiresAt
            : urgency(b) - urgency(a))
      )
    let answered = false
    let unanswered = false
    for (const { hash, session, cookie } of rows) {
      if (session.expiresAt <= now() || !(await isOwner(session))) {
        await endSession(hash, session.expiresAt <= now() ? 'ran out' : 'another owner')
      } else if (cookie) {
        if (session.held) {
          // While the CRM gives no answer, one held sign-in a look is enough to notice it is back.
          if (unanswered && !answered) {
            continue
          }
          triedAt.set(hash, now())
        }
        const check = await crm(cfg.crmUrl).verify(cookie)
        answered ||= check.status !== 'unavailable'
        unanswered ||= check.status === 'unavailable'
        if (check.status === 'rejected') {
          await endSession(hash, 'refused by the CRM')
        } else if (check.status === 'ok' && !(await isOwner(check.identity))) {
          await endSession(hash, 'another owner')
        } else if (check.status === 'ok') {
          if (session.held) {
            noteUsableAgain()
          }
          store().confirm(hash)
          await store().update(hash, { okAt: now(), held: false })
        } else if (now() - Math.max(session.okAt, startedAt) > cfg.graceMs) {
          // The CRM could not be asked for longer than the grace time. Time this server was not running does not count.
          await holdSession(hash)
        }
      }
    }
  }
}
