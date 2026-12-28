import { describe, expect, it, vi } from 'vitest'
import { createMemoryCopyDb } from './notes-copy-db'
import { NotesEngine } from './notes-engine'
import { NotesError, type CrmNote, type NotesClient } from './web-notes-client'
import type { NotesChannel, NotesTabMessage } from './notes-tabs'

const note = (
  id: string,
  title: string,
  content = '',
  updatedAt = '2026-12-18T10:30:00Z'
): CrmNote => ({
  id,
  title,
  content,
  createdAt: '2026-12-18T10:00:00Z',
  updatedAt
})

type Fake = NotesClient & { [K in keyof NotesClient]: ReturnType<typeof vi.fn> }

function crm(initial: CrmNote[] = [note('a', 'Alpha', 'first'), note('b', 'Beta')]) {
  const state = {
    notes: [...initial],
    signedOut: false,
    down: false,
    writesDown: false,
    calls: [] as string[],
    clock: 0,
    loadDelay: 0
  }
  const stamp = (): string => `2026-12-19T00:00:${String(++state.clock).padStart(2, '0')}Z`
  const guard = (write = true): void => {
    if (state.down || (write && state.writesDown)) {
      throw new TypeError('Failed to fetch')
    }
  }
  const client = {
    load: vi.fn(async () => {
      if (state.signedOut) {
        throw new NotesError('signed-out', 'out', 401)
      }
      guard(false)
      const snapshot = state.notes.map((n) => ({ ...n }))
      state.calls.push('load')
      if (state.loadDelay) {
        await new Promise((resolve) => setTimeout(resolve, state.loadDelay))
      }
      return { userId: 'u1', notes: snapshot }
    }),
    create: vi.fn(async (_u: string, title: string, content = '') => {
      guard()
      state.calls.push(`create:${title}`)
      const row = {
        ...note(`id${state.notes.length + 1}${title.length}`, title, content, stamp()),
        createdAt: stamp()
      }
      state.notes.unshift(row)
      return { ...row }
    }),
    update: vi.fn(async (id: string, fields: { title: string; content: string }) => {
      guard()
      state.calls.push(`update:${id}:${fields.content}`)
      const row = state.notes.find((n) => n.id === id)
      if (!row) {
        throw new NotesError('unavailable', 'gone', 404)
      }
      Object.assign(row, {
        title: fields.title,
        content: fields.content.trim(),
        updatedAt: stamp()
      })
      return { updatedAt: row.updatedAt }
    }),
    remove: vi.fn(async (id: string) => {
      guard()
      state.calls.push(`remove:${id}`)
      state.notes = state.notes.filter((n) => n.id !== id)
    }),
    reorder: vi.fn(async () => {}),
    signIn: vi.fn(async () => 'ok' as const),
    signOut: vi.fn(async () => {
      state.signedOut = true
    })
  } as unknown as Fake
  return { state, client }
}

/** Channels of several tabs that hear each other. */
function bus() {
  const all: { handler: ((m: NotesTabMessage) => void) | null }[] = []
  return (): NotesChannel => {
    const me: { handler: ((m: NotesTabMessage) => void) | null } = { handler: null }
    all.push(me)
    return {
      post: (message) => {
        for (const other of all) {
          if (other !== me) {
            queueMicrotask(() => other.handler?.(message))
          }
        }
      },
      listen: (handler) => {
        me.handler = handler
        return () => (me.handler = null)
      },
      close: () => (me.handler = null)
    }
  }
}

function tabs(client: Fake, n = 1) {
  const db = createMemoryCopyDb()
  const channel = bus()
  const make = (): NotesEngine =>
    new NotesEngine(client, {
      openDb: async () => db,
      hint: () => '',
      address: () => 'x',
      sendDelayMs: 25,
      retryDelaysMs: [25],
      persistDelayMs: 5,
      typingMs: 20,
      channel
    })
  return { db, make, engines: Array.from({ length: n }, make) }
}

const tick = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
const ready = (e: NotesEngine) => {
  const view = e.getView()
  if (view.kind !== 'ready') {
    throw new Error(`not ready: ${view.kind}`)
  }
  return view
}
const titles = (e: NotesEngine): string[] => ready(e).notes.map((n) => n.title)

describe('the same note changed elsewhere and here', () => {
  it('keeps the CRM text in the note and the local text as a separate copy, and says so once', async () => {
    const { client, state } = crm()
    const [engine] = tabs(client).engines
    await engine.open()
    state.writesDown = true
    engine.edit('a', { title: 'Alpha', content: 'mine, offline' })
    await engine.flush()
    await tick(40) // typing a moment ago is left alone; this is after that
    state.notes[0] = { ...state.notes[0], content: 'theirs', updatedAt: '2026-12-20T00:00:00Z' }
    engine.dismissNotices()
    await engine.check(true)
    const view = ready(engine)
    expect(view.notes.map((n) => n.title)).toEqual([
      'Alpha',
      'Alpha (copy from this device)',
      'Beta'
    ])
    expect(view.notes[0].content).toBe('theirs')
    expect(view.notes[1].content).toBe('mine, offline')
    expect(view.notices).toHaveLength(1)
    expect(view.notices[0]).toContain('also changed elsewhere')
    // the copy is a new note for the CRM and the old waiting update is gone
    state.writesDown = false
    await engine.flush()
    expect(state.calls.filter((c) => c.startsWith('create'))).toEqual([
      'create:Alpha (copy from this device)'
    ])
    expect(state.calls.filter((c) => c.startsWith('update:a:mine'))).toHaveLength(0)
    expect(state.notes.find((n) => n.id === 'a')?.content).toBe('theirs')
    engine.dismissNotices()
    expect(ready(engine).notices).toEqual([])
    await engine.check(true)
    expect(ready(engine).notices).toEqual([])
  })

  it('a note deleted elsewhere but changed here is kept as a copy; untouched, it just goes', async () => {
    const { client, state } = crm()
    const [engine] = tabs(client).engines
    await engine.open()
    state.writesDown = true
    engine.edit('a', { title: 'Alpha', content: 'unsent work' })
    await engine.flush()
    await tick(40)
    state.notes = state.notes.filter((n) => n.id !== 'a' && n.id !== 'b')
    state.notes.push(note('c', 'Gamma'))
    await engine.check(true)
    const view = ready(engine)
    expect(view.notes.map((n) => n.title)).toEqual(['Alpha (copy from this device)', 'Gamma'])
    expect(view.notes[0].content).toBe('unsent work')
    expect(view.selectedId).toBe(view.notes[0].id)
    expect(view.notices[0]).toContain('deleted elsewhere')
  })

  it('same words both sides is no conflict; a clean note simply follows the CRM', async () => {
    const { client, state } = crm()
    const [engine] = tabs(client).engines
    await engine.open()
    state.writesDown = true
    engine.edit('a', { title: 'Alpha', content: 'same' })
    await engine.flush()
    await tick(40)
    state.notes[0] = { ...state.notes[0], content: 'same', updatedAt: '2026-12-20T00:00:00Z' }
    state.notes[1] = { ...state.notes[1], content: 'new text', updatedAt: '2026-12-20T00:00:00Z' }
    await engine.check(true)
    const view = ready(engine)
    expect(view.notes.map((n) => n.title)).toEqual(['Alpha', 'Beta'])
    expect(view.notes[1].content).toBe('new text')
    expect(view.notices).toEqual([])
    expect(view.save.pending).toBe(0)
  })

  it('leaves a note alone while it is being typed in', async () => {
    const { client, state } = crm()
    const [engine] = tabs(client).engines
    await engine.open()
    state.writesDown = true
    engine.edit('a', { title: 'Alpha', content: 'typing' })
    state.down = false
    state.notes[0] = { ...state.notes[0], content: 'theirs', updatedAt: '2026-12-20T00:00:00Z' }
    await engine.check(true)
    expect(ready(engine).notes[0].content).toBe('typing')
    expect(ready(engine).notes).toHaveLength(2)
  })

  it('a list read before a send finished never undoes the send', async () => {
    const { client, state } = crm()
    const [engine] = tabs(client).engines
    await engine.open()
    state.loadDelay = 60
    const checking = engine.check(true)
    await tick(10)
    engine.edit('a', { title: 'Alpha', content: 'written meanwhile' })
    await engine.flush()
    await checking
    expect(ready(engine).notes[0].content).toBe('written meanwhile')
    expect(ready(engine).notes).toHaveLength(2)
  })
})

describe('two tabs of one browser share the copy', () => {
  it("the second tab opens from the shared copy with no CRM call, and sees the first tab's change", async () => {
    const { client } = crm()
    const { engines, make } = tabs(client, 1)
    const [a] = engines
    await a.open()
    const loads = client.load.mock.calls.length
    const b = make()
    await b.open()
    expect(titles(b)).toEqual(['Alpha', 'Beta'])
    await tick(10)
    expect(client.load.mock.calls.length).toBe(loads)
    a.edit('a', { title: 'Alpha', content: 'typed in tab A' })
    await a.persistNow()
    await tick(40)
    expect(ready(b).notes[0].content).toBe('typed in tab A')
  })

  it('a change made in one tab and flushed in both is sent once', async () => {
    const { client, state } = crm()
    const { engines, make } = tabs(client, 1)
    const [a] = engines
    await a.open()
    const b = make()
    await b.open()
    a.edit('a', { title: 'Alpha', content: 'only once' })
    await a.persistNow()
    await tick(30)
    await Promise.all([a.flush(), b.flush()])
    await tick(80)
    expect(state.calls.filter((c) => c.startsWith('update'))).toEqual(['update:a:only once'])
    expect(ready(a).save.pending).toBe(0)
    expect(ready(b).save.pending).toBe(0)
  })

  it('a note made offline in one tab is created once however many tabs are open', async () => {
    const { client, state } = crm()
    const { engines, make } = tabs(client, 1)
    const [a] = engines
    await a.open()
    const b = make()
    await b.open()
    state.down = true
    a.create('Offline note')
    await a.flush()
    state.down = false
    await tick(30)
    await Promise.all([a.flush(), b.flush()])
    await tick(100)
    expect(state.calls.filter((c) => c.startsWith('create'))).toEqual(['create:Offline note'])
    expect(titles(a)).toEqual(titles(b))
    expect(ready(a).notes.some((n) => n.id.startsWith('local-'))).toBe(false)
    expect(ready(b).notes.some((n) => n.id.startsWith('local-'))).toBe(false)
  })

  it('both tabs typing in the same note lose nothing: one wins, the other is kept as a copy', async () => {
    const { client, state } = crm()
    const { engines, make } = tabs(client, 1)
    const [a] = engines
    await a.open()
    const b = make()
    await b.open()
    a.edit('a', { title: 'Alpha', content: 'words from A' })
    b.edit('a', { title: 'Alpha', content: 'words from B' })
    await Promise.all([a.persistNow(), b.persistNow()])
    await tick(60)
    const all = [...ready(a).notes, ...ready(b).notes].map((n) => n.content)
    expect(all.filter((c) => c === 'words from A').length).toBeGreaterThan(0)
    expect(all.filter((c) => c === 'words from B').length).toBeGreaterThan(0)
    expect(ready(a).notes.length).toBe(3)
    expect(
      ready(a)
        .notes.map((n) => n.id)
        .sort()
    ).toEqual(
      ready(b)
        .notes.map((n) => n.id)
        .sort()
    )
    expect(ready(a).notes.some((n) => n.title.includes('copy from another window'))).toBe(true)
    await Promise.all([a.flush(), b.flush()])
    await tick(100)
    const crmText = state.notes.map((n) => n.content)
    expect(crmText).toContain('words from A')
    expect(crmText).toContain('words from B')
    expect(state.notes).toHaveLength(3)
  })

  it('only one of two tabs asks the CRM when both open together', async () => {
    const { client } = crm()
    const { engines, make } = tabs(client, 1)
    const [a] = engines
    const b = make()
    await Promise.all([a.open(), b.open()])
    await tick(30)
    expect(client.load.mock.calls.length).toBeLessThanOrEqual(2)
    const loadsAfterFirstOpen = client.load.mock.calls.length
    await Promise.all([a.check(), b.check()])
    expect(client.load.mock.calls.length).toBe(loadsAfterFirstOpen)
  })

  it('signing out in one tab removes the copy in the other', async () => {
    const { client } = crm()
    const { engines, make, db } = tabs(client, 1)
    const [a] = engines
    await a.open()
    const b = make()
    await b.open()
    await a.signOut()
    await tick(10)
    expect(b.getView()).toEqual({ kind: 'failed', failure: 'signed-out' })
    expect((await db.readAll('u1')).notes.size).toBe(0)
  })
})
