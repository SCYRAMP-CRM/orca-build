// Orca's supervised workers started from the chat a talk is in: what the page shows under that chat, read through the same method the page
// uses (orchestration.workerDockRead, this computer's owner only), so the voice hears of nothing the owner cannot see there. Read only:
// nothing here stops or steers a worker. Read beside the chat, no more often than the chat list.

const ENDED_MS = 30 * 60_000
const ENDED = 8
const clip = (text) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
// A dock that has not been read yet, or of another chat.
const empty = (key) => ({
  key,
  at: 0,
  live: new Map(),
  ended: [],
  chats: [],
  busy: false,
  ok: false
})

export function createWorkerReader({ call, sessionOf, everyMs = 5000, now = Date.now }) {
  async function read(state, sessionId) {
    const party = `orca_session_id:${sessionId}`
    const dock = await call('orchestration.workerDockRead', {
      party,
      currentOnly: true,
      includeRows: true
    })
    const live = new Map()
    for (const row of dock?.rows ?? []) {
      live.set(row.dispatchId, {
        id: row.dispatchId,
        name: clip(row.name),
        title: clip(row.title),
        state: row.state,
        since: row.changedAt ?? row.startedAt ?? null,
        started: row.startedAt ?? null,
        ended: false,
        outcome: ''
      })
    }
    // A worker that left the dock is over: how it ended is asked once. Only the outcome is kept, never what it wrote.
    for (const [id, was] of state.live) {
      if (!live.has(id)) {
        const result = await call('orchestration.workerDockResult', { party, dispatch: id }).catch(
          () => null
        )
        state.ended.push({
          ...was,
          ended: true,
          outcome: result?.outcome ?? '',
          since: result?.at ?? now()
        })
      }
    }
    state.live = live
    state.ended = state.ended
      .filter((row) => !live.has(row.id) && now() - row.since < ENDED_MS)
      .slice(-ENDED)
    state.chats = (dock?.elsewhere ?? []).map((entry) => ({
      title: clip(entry.title),
      running: entry.running
    }))
    state.ok = true // the dock was read: a chat with no worker in it is then known to have none
  }

  /** The chat's snapshot with its workers, when it has any. */
  function attach(t, key, snapshot) {
    const state = t.workers
    if (!snapshot || state?.key !== key) {
      return snapshot
    }
    const { workers: _workers, otherChats: _chats, workersKnown: _known, ...rest } = snapshot
    const rows = [...state.live.values(), ...state.ended]
    return {
      ...rest,
      ...(rows.length ? { workers: rows } : {}),
      ...(state.ok ? { workersKnown: true } : {}),
      ...(state.chats.length ? { otherChats: state.chats } : {})
    }
  }

  /** Called on the talk's own step. The first read of a chat is waited for; later ones run beside it and call `changed`. */
  async function step(t, key, changed) {
    const sessionId = sessionOf(key)
    if (!sessionId) {
      return
    }
    const first = t.workers?.key !== key
    if (first) {
      t.workers = empty(key)
    }
    const state = t.workers
    if (state.busy || (!first && now() - state.at < everyMs)) {
      return
    }
    state.busy = true
    // A server without the method, or a read that failed: what was last read stands.
    const done = read(state, sessionId)
      .catch(() => {})
      .finally(() => {
        state.at = now()
        state.busy = false
        if (!t.closed && t.workers === state) {
          changed()
        }
      })
    if (first) {
      await done
    }
  }

  return { step, attach }
}
