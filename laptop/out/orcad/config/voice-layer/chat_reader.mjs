// How the voice's PC chat bridge reads ONE chat into its record (item 357 part 2): the first tail, the older pages in the background,
// and then only what is newer than the last read. `getTalk` names the talk the bridge holds now; `sessionOf` turns a chat key into its id.
export const HISTORY_LIMIT = 200

export function createChatReader({
  call,
  app,
  sessionOf,
  getTalk,
  pageMs = 20,
  recordCap = 24_000_000
}) {
  /** One chat's tail. With `t`, the page also goes into the talk's record of that chat and the report carries the record. */
  async function readChat(key, t = null) {
    const sessionId = sessionOf(key)
    const entry = getTalk()?.chats.find((chat) => chat.key === key)
    if (!sessionId) {
      throw new Error('unknown chat')
    }
    const recording = t?.record && t.recordKey === key && typeof app.withChatRecord === 'function'
    const result = await call('agentSession.history', {
      sessionId,
      direction: 'tail',
      limit: recording && !t.cursor ? HISTORY_LIMIT : 75
    })
    const read = app.readVoiceChat(
      result,
      { title: entry?.label ?? 'chat', agent: getTalk()?.meta.get(key)?.agent ?? 'claude' },
      { key, chats: getTalk()?.chats ?? [] }
    )
    if (!recording || !result.page) {
      return read
    }
    if (result.ok === false) {
      // The server's history was reset: what was held may no longer be true.
      t.record = app.createChatRecord()
      t.paging = null
      t.more = false
      t.cursor = null
    }
    t.record.add(result.page)
    // From here on only what is newer than this read is asked for. Only the first read sets the place: a later one holds the newest
    // messages only, and moving the place past it would lose a change to an older one.
    if (!t.cursor) {
      t.cursor = result.page.liveCursor ?? result.page.window?.newest ?? null
      t.sig = null
    }
    if (!t.paging && result.page.hasOlder) {
      t.paging = pageBack(t, t.record, result.page)
    }
    return app.withChatRecord(read, t.record, t.more)
  }

  /** Reads the older part of the chat in the background, one page of 200 at a time, until there is no more or the cap is reached. */
  async function pageBack(t, record, first) {
    t.more = first.hasOlder
    let page = first
    try {
      while (page.hasOlder && page.window?.oldest && !t.closed && t.record === record) {
        if (record.size() >= recordCap) {
          return
        }
        const result = await call('agentSession.history', {
          sessionId: sessionOf(t.recordKey),
          direction: 'before',
          cursor: page.window.oldest,
          limit: HISTORY_LIMIT
        })
        if (!result?.page || result.ok === false || t.closed || t.record !== record) {
          return
        }
        record.add(result.page)
        const moved = result.page.window?.oldest?.sequence !== page.window.oldest.sequence
        page = result.page
        t.more = page.hasOlder && moved
        await new Promise((resolve) => setTimeout(resolve, pageMs))
      }
      t.more = false
    } catch {
      // what was read stays; the voice is told older messages may be missing
    } finally {
      t.stale = true
    }
  }

  /** A fresh record for a talk that begins in, or moves to, `key`: nothing of another chat is ever kept. */
  function newRecord(t, key) {
    t.record = app.createChatRecord ? app.createChatRecord() : null
    t.recordKey = key
    t.paging = null
    t.more = false
    t.cursor = null
    t.sig = null
    t.fullAt = 0
  }

  /** What the work-state parts of a page say, to tell a change that has no new row (a job started, a request waiting). */
  const stateOf = (page) =>
    JSON.stringify([
      page.working,
      page.queuedMessages,
      page.backgroundTasks,
      page.actionablePromptIds,
      page.latestTurn?.turn?.state
    ])

  /**
   * Asks only for what is newer than the last read. Takes it into the record and answers whether anything changed, so that the whole
   * report is read and built only then (and once a second as a safety net).
   */
  async function newsSince(t, key) {
    const sessionId = sessionOf(key)
    let news = false
    for (let round = 0; round < 5; round += 1) {
      const result = await call('agentSession.history', {
        sessionId,
        direction: 'after',
        cursor: t.cursor,
        limit: HISTORY_LIMIT
      })
      if (t.closed || t.current !== key || t.recordKey !== key) {
        return false
      }
      // The server's history was reset: the whole chat is read again.
      if (result.ok === false || !result.page) {
        // Nothing held of the old history may stay beside the new: start the record again.
        newRecord(t, key)
        return true
      }
      const page = result.page
      const state = stateOf(page)
      if (
        page.items.length > 0 ||
        page.removedItemIds?.length > 0 ||
        (t.sig !== null && state !== t.sig)
      ) {
        t.record.add(page)
        news = true
      }
      t.sig = state
      t.cursor = page.window?.nextCursor ?? t.cursor
      if (!page.hasNewer) {
        break
      }
    }
    return news
  }

  const LOOKUP_EXTRA_MS = 400

  /** What the chat holds about `words`. A hit the server cut is read whole, and a chat not yet read back far enough is also asked. */
  async function lookUp(t, words, limit) {
    const sessionId = sessionOf(t.recordKey)
    const record = t.record
    let found = record.find(words, limit)
    const wholeOf = async (itemId) => {
      const read = await call('agentSession.item', { sessionId, itemId })
      if (read?.item) {
        record.supply(read.item)
      }
    }
    const jobs = []
    const best = found[0]
    if (best?.cut && best.missing > 0) {
      jobs.push(wholeOf(best.itemId))
    }
    if (t.more) {
      const asked = (
        words.toLowerCase().match(/\p{N}+(?:[.,]\p{N}+)*|[\p{L}\p{N}]{3,}/gu) ?? []
      ).sort((a, b) => Number(/^\d/.test(b)) - Number(/^\d/.test(a)) || b.length - a.length)
      if (asked[0]) {
        jobs.push(
          call('agentSession.find', { sessionId, query: asked[0], firstOnly: true }).then((hit) =>
            hit?.match?.itemId && !record.has(hit.match.itemId)
              ? wholeOf(hit.match.itemId)
              : undefined
          )
        )
      }
    }
    if (jobs.length > 0) {
      let timer
      await Promise.race([
        Promise.allSettled(jobs),
        new Promise((resolve) => {
          timer = setTimeout(resolve, LOOKUP_EXTRA_MS)
        })
      ])
      clearTimeout(timer)
      found = record.find(words, limit)
    }
    return found.map(({ who, text, at }) => ({ who, text, at }))
  }

  return { readChat, newRecord, newsSince, lookUp }
}
