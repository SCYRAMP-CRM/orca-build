import { describe, expect, it, vi } from 'vitest'
import { createMemoryCopyDb } from './notes-copy-db'
import { NotesEngine } from './notes-engine'
import { NotesError, type CrmNote, type NotesClient } from './web-notes-client'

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

/** A CRM stand-in: keeps notes, counts calls, can be down. */
function crm(initial: CrmNote[] = [note('a', 'Alpha', 'first'), note('b', 'Beta')]) {
  const state = {
    notes: [...initial],
    down: false,
    out: false,
    calls: [] as string[],
    clock: 0,
    refuse: false
  }
  const guard = (): void => {
    if (state.down) {
      throw new TypeError('Failed to fetch')
    }
    if (state.out) {
      throw new NotesError('signed-out', 'out', 401)
    }
  }
  const stamp = (): string => `2026-12-19T00:00:${String(++state.clock).padStart(2, '0')}Z`
  const client = {
    load: vi.fn(async () => {
      guard()
      state.calls.push('load')
      return { userId: 'u1', notes: state.notes.map((n) => ({ ...n })) }
    }),
    create: vi.fn(async (_u: string, title: string, content = '') => {
      guard()
      state.calls.push(`create:${title}`)
      const row = {
        ...note(`id${state.notes.length + 1}`, title, content.trim(), stamp()),
        createdAt: stamp()
      }
      state.notes.unshift(row)
      return { ...row }
    }),
    update: vi.fn(async (id: string, fields: { title: string; content: string }) => {
      guard()
      state.calls.push(`update:${id}:${fields.content}`)
      if (state.refuse) {
        throw new NotesError('failed', 'no', 403)
      }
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
    reorder: vi.fn(async (ids: string[]) => {
      guard()
      state.calls.push(`reorder:${ids.join(',')}`)
    }),
    signIn: vi.fn(async () => 'ok' as const),
    signOut: vi.fn(async () => {})
  } as unknown as Fake
  return { state, client }
}

function engineFor(client: Fake, db = createMemoryCopyDb()) {
  const make = (): NotesEngine =>
    new NotesEngine(client, {
      openDb: async () => db,
      hint: () => '',
      address: () => 'x',
      sendDelayMs: 25,
      retryDelaysMs: [25],
      persistDelayMs: 5
    })
  return { db, make }
}

const tick = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
const ready = (e: NotesEngine) => {
  const view = e.getView()
  if (view.kind !== 'ready') {
    throw new Error(`not ready: ${view.kind}`)
  }
  return view
}

describe('changes wait on this device and go to the CRM afterwards', () => {
  it('keeps a change on the device at once and sends one call about two seconds after typing stops', async () => {
    const { client, state } = crm()
    const { make, db } = engineFor(client)
    const engine = make()
    await engine.open()
    engine.edit('a', { title: 'Alpha', content: 'f' })
    engine.edit('a', { title: 'Alpha', content: 'fi' })
    engine.edit('a', { title: 'Alpha', content: 'fir, final' })
    expect(ready(engine).notes[0].content).toBe('fir, final')
    expect(ready(engine).save).toMatchObject({ state: 'waiting', pending: 1 })
    expect(client.update).not.toHaveBeenCalled()
    await engine.persistNow()
    const copy = await db.readAll('u1')
    expect(copy.notes.get('a')?.content).toBe('fir, final')
    expect(copy.outbox).toHaveLength(1)
    await tick(80)
    expect(client.update).toHaveBeenCalledTimes(1)
    expect(state.calls.filter((c) => c.startsWith('update'))).toEqual(['update:a:fir, final'])
    expect(ready(engine).save).toMatchObject({ state: 'saved', pending: 0 })
  })

  it('sends at once when the note, Notes or the page is closed (flush)', async () => {
    const { client } = crm()
    const engine = engineFor(client).make()
    await engine.open()
    engine.edit('a', { title: 'Alpha', content: 'changed' })
    await engine.flush()
    expect(client.update).toHaveBeenCalledWith('a', { title: 'Alpha', content: 'changed' })
  })

  it('offline: waits, then sends once when the CRM answers again', async () => {
    const { client, state } = crm()
    const engine = engineFor(client).make()
    await engine.open()
    state.down = true
    engine.edit('a', { title: 'Alpha', content: 'offline text' })
    await engine.flush()
    expect(ready(engine).save).toMatchObject({
      state: 'waiting',
      reason: 'No connection to the CRM'
    })
    state.down = false
    await tick(80)
    expect(state.calls.filter((c) => c.startsWith('update'))).toEqual(['update:a:offline text'])
    expect(ready(engine).save.state).toBe('saved')
    await tick(60)
    expect(state.calls.filter((c) => c.startsWith('update'))).toHaveLength(1)
  })

  it('survives a restart of the browser: the waiting change is still there and goes out once', async () => {
    const { client, state } = crm()
    const { make, db } = engineFor(client)
    const first = make()
    await first.open()
    state.down = true
    first.edit('a', { title: 'Alpha', content: 'before restart' })
    first.create('Made offline')
    await first.flush()
    await first.persistNow()
    // a new page: nothing in memory, only the copy
    first.dispose()
    state.down = false
    const second = make()
    await second.open()
    expect(ready(second).save.pending).toBe(2)
    expect(ready(second).notes.some((n) => n.title === 'Made offline')).toBe(true)
    await tick(120)
    expect(state.calls.filter((c) => c.startsWith('update') || c.startsWith('create'))).toEqual([
      'update:a:before restart',
      'create:Made offline'
    ])
    expect(ready(second).save.state).toBe('saved')
    expect((await db.readAll('u1')).outbox).toHaveLength(0)
  })

  it('sends in the order the changes were made, once each', async () => {
    const { client, state } = crm()
    const engine = engineFor(client).make()
    await engine.open()
    state.down = true
    engine.edit('b', { title: 'Beta', content: 'one' })
    engine.reorder(['b', 'a'])
    engine.remove('a')
    await engine.flush()
    state.calls.length = 0
    state.down = false
    await engine.flush()
    expect(state.calls).toEqual(['update:b:one', 'reorder:b,a', 'remove:a'])
  })

  it('a note made and edited offline is one create call with the final text; deleting it sends nothing', async () => {
    const { client, state } = crm()
    const engine = engineFor(client).make()
    await engine.open()
    state.down = true
    const made = engine.create('Draft')
    engine.edit(made!.id, { title: 'Draft', content: 'a' })
    engine.edit(made!.id, { title: 'Draft 2', content: 'ab' })
    const gone = engine.create('Throwaway')
    engine.remove(gone!.id)
    await engine.flush()
    state.down = false
    await engine.flush()
    expect(state.calls.filter((c) => c.startsWith('create'))).toEqual(['create:Draft 2'])
    expect(client.create).toHaveBeenLastCalledWith('u1', 'Draft 2', 'ab')
    expect(client.remove).not.toHaveBeenCalled()
    expect(ready(engine).notes.map((n) => n.title)).toEqual(['Draft 2', 'Alpha', 'Beta'])
    expect(ready(engine).notes[0].id).toBe('id3')
    expect(ready(engine).selectedId).toBe('id3')
  })

  it('text typed while the create call is on its way goes after it as an update of the new note', async () => {
    const { client, state } = crm()
    let release: () => void = () => {}
    client.create.mockImplementationOnce(async (_u: string, title: string) => {
      await new Promise<void>((resolve) => (release = resolve))
      const row = note('idX', title, '', '2026-12-19T01:00:00Z')
      state.notes.unshift(row)
      return row
    })
    const engine = engineFor(client).make()
    await engine.open()
    const made = engine.create('New')!
    await tick(40)
    engine.edit(made.id, { title: 'New', content: 'typed meanwhile' })
    release()
    await tick(120)
    expect(client.update).toHaveBeenCalledWith('idX', { title: 'New', content: 'typed meanwhile' })
    expect(ready(engine).notes[0]).toMatchObject({ id: 'idX', content: 'typed meanwhile' })
  })

  it('does not make a note twice when the answer to a create call was lost', async () => {
    const { client, state } = crm()
    const engine = engineFor(client).make()
    await engine.open()
    // the CRM makes the note but the answer never arrives
    client.create.mockImplementationOnce(async (_u: string, title: string) => {
      state.notes.unshift({
        ...note('idLost', title, '', '2026-12-19T01:00:00Z'),
        createdAt: new Date().toISOString()
      })
      throw new TypeError('connection lost')
    })
    engine.create('Lost answer')
    await engine.flush()
    expect(ready(engine).save.state).toBe('waiting')
    await tick(80)
    expect(client.create).toHaveBeenCalledTimes(1)
    expect(state.notes.filter((n) => n.title === 'Lost answer')).toHaveLength(1)
    expect(ready(engine).notes[0].id).toBe('idLost')
    expect(ready(engine).save.state).toBe('saved')
  })

  it('a refused change says why and does not block the others', async () => {
    const { client, state } = crm()
    const engine = engineFor(client).make()
    await engine.open()
    state.refuse = true
    engine.edit('a', { title: 'Alpha', content: 'refused' })
    engine.reorder(['b', 'a'])
    await engine.flush()
    expect(ready(engine).save).toMatchObject({ state: 'failed' })
    expect(ready(engine).save.reason).toContain('creator or an admin')
    expect(client.reorder).toHaveBeenCalled()
    expect(ready(engine).save.pending).toBe(1)
  })

  it('signed out: stops with a plain reason and goes on after signing in again', async () => {
    const { client, state } = crm()
    const engine = engineFor(client).make()
    await engine.open()
    state.out = true
    engine.edit('a', { title: 'Alpha', content: 'after expiry' })
    await engine.flush()
    expect(ready(engine).save).toMatchObject({
      state: 'failed',
      reason: 'Sign in to the CRM again'
    })
    state.out = false
    await engine.flush()
    expect(client.update).toHaveBeenLastCalledWith('a', { title: 'Alpha', content: 'after expiry' })
    expect(ready(engine).save.state).toBe('saved')
  })

  it('a check never brings back a deleted note or replaces a waiting change', async () => {
    const { client, state } = crm()
    const engine = engineFor(client).make()
    await engine.open()
    state.down = true
    engine.remove('b')
    engine.edit('a', { title: 'Alpha', content: 'mine, waiting' })
    state.down = false
    state.notes = state.notes.map((n) =>
      n.id === 'a' ? { ...n, content: 'theirs', updatedAt: '2026-12-20T00:00:00Z' } : n
    )
    await engine.check(true)
    const view = ready(engine)
    expect(view.notes.map((n) => n.id)).toEqual(['a'])
    expect(view.notes[0].content).toBe('mine, waiting')
  })

  it('sign-out with unsent changes says so first; "anyway" removes the copy', async () => {
    const { client, state } = crm()
    const { make, db } = engineFor(client)
    const engine = make()
    await engine.open()
    state.down = true
    engine.edit('a', { title: 'Alpha', content: 'unsent' })
    expect(await engine.signOut()).toEqual({ done: false, pending: 1 })
    expect(client.signOut).not.toHaveBeenCalled()
    expect(ready(engine).notes).toHaveLength(2)
    expect(await engine.signOut(true)).toEqual({ done: true })
    expect(client.signOut).toHaveBeenCalled()
    expect((await db.readAll('u1')).notes.size).toBe(0)
    expect(await db.readPointer()).toBeNull()
  })

  it('sign-out with nothing waiting goes straight through', async () => {
    const { client } = crm()
    const engine = engineFor(client).make()
    await engine.open()
    expect(await engine.signOut()).toEqual({ done: true })
  })

  it('a refused sign-in hides a copy with unsent changes and removes one without', async () => {
    const { client, state } = crm()
    const { make, db } = engineFor(client)
    const engine = make()
    await engine.open()
    state.down = true
    engine.edit('a', { title: 'Alpha', content: 'unsent' })
    await engine.persistNow()
    await engine.refused()
    expect(engine.getView()).toEqual({ kind: 'failed', failure: 'signed-out' })
    expect((await db.readAll('u1')).outbox).toHaveLength(1)
    state.down = false
    await engine.flush()
    await engine.check(true)
    expect(ready(engine).save.state).toBe('saved')
    await engine.refused()
    expect((await db.readAll('u1')).notes.size).toBe(0)
  })

  it('keeps no secret in the copy or the waiting list', async () => {
    const { client, state } = crm()
    const { make, db } = engineFor(client)
    const engine = make()
    await engine.open()
    state.down = true
    engine.edit('a', { title: 'Alpha', content: 'plain words' })
    await engine.persistNow()
    expect(JSON.stringify([await db.readAll('u1'), await db.readPointer()])).not.toMatch(
      /password|token|cookie|csrf|secret/i
    )
  })

  it('the copy and the waiting list hold 500 notes and one note of a megabyte', async () => {
    const many = Array.from({ length: 500 }, (_, i) => note(`n${i}`, `Note ${i}`, `text ${i}`))
    const { client } = crm(many)
    const { make, db } = engineFor(client)
    const engine = make()
    await engine.open()
    const big = 'x'.repeat(1_000_000)
    engine.edit('n3', { title: 'Note 3', content: big })
    await engine.persistNow()
    expect((await db.readAll('u1')).notes.size).toBe(500)
    expect((await db.readAll('u1')).notes.get('n3')?.content.length).toBe(1_000_000)
    await engine.flush()
    expect(client.update).toHaveBeenCalledTimes(1)
  })
})
