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
function fakeClient(notes: () => CrmNote[], userId = 'u1'): Fake {
  return {
    load: vi.fn(async () => ({ userId, notes: notes() })),
    create: vi.fn(),
    update: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    reorder: vi.fn(async () => {}),
    signIn: vi.fn(async () => 'ok' as const),
    signOut: vi.fn(async () => {})
  } as never
}

function rig(client: Fake, db = createMemoryCopyDb(), clock = { now: 1_000_000 }) {
  const make = (): NotesEngine =>
    new NotesEngine(client, {
      openDb: async () => db,
      now: () => clock.now,
      hint: () => '',
      address: () => 'https://example.test'
    })
  return { db, clock, make }
}

const tick = (ms = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

describe('notes copy on this device', () => {
  it('the first open waits for the CRM, the next page load opens from the copy with no call', async () => {
    const client = fakeClient(() => [note('a', 'Alpha', 'first'), note('b', 'Beta')])
    const { make, clock } = rig(client)
    const first = make()
    await first.open()
    expect(client.load).toHaveBeenCalledTimes(1)
    expect(first.getView()).toMatchObject({ kind: 'ready', selectedId: 'a' })

    clock.now += 4000
    const second = make()
    await second.open()
    const view = second.getView()
    expect(view.kind === 'ready' && view.notes.map((n) => n.title)).toEqual(['Alpha', 'Beta'])
    await tick(5)
    expect(client.load).toHaveBeenCalledTimes(1)
  })

  it('opens within ten seconds of the last look make no CRM call; later ones check quietly', async () => {
    const client = fakeClient(() => [note('a', 'Alpha')])
    const { make, clock } = rig(client)
    const engine = make()
    await engine.open()
    for (let i = 0; i < 10; i++) {
      clock.now += 900
      await engine.open()
    }
    await tick(5)
    expect(client.load).toHaveBeenCalledTimes(1)
    clock.now += 11_000
    await engine.open()
    await tick(5)
    expect(client.load).toHaveBeenCalledTimes(2)
    await engine.open()
    await tick(5)
    expect(client.load).toHaveBeenCalledTimes(2)
  })

  it('after five minutes one quiet check runs once the notes are shown', async () => {
    let remote = [note('a', 'Alpha', 'one')]
    const client = fakeClient(() => remote)
    const { make, clock } = rig(client)
    const engine = make()
    await engine.open()
    clock.now += 5 * 60_000 + 1
    remote = [note('a', 'Alpha', 'two', '2026-12-18T11:00:00Z')]
    const seen: string[] = []
    engine.subscribe((view) => view.kind === 'ready' && seen.push(view.notes[0].content))
    await engine.open()
    expect(seen[0]).toBe('one')
    await tick(5)
    expect(client.load).toHaveBeenCalledTimes(2)
    const view = engine.getView()
    expect(view.kind === 'ready' && view.notes[0].content).toBe('two')
    // a second open right after is within the new five minutes
    await engine.open()
    await tick(5)
    expect(client.load).toHaveBeenCalledTimes(2)
  })

  it('a refresh checks at once and never polls', async () => {
    const client = fakeClient(() => [note('a', 'Alpha')])
    const { make } = rig(client)
    const engine = make()
    await engine.open()
    await engine.check(true)
    expect(client.load).toHaveBeenCalledTimes(2)
    await tick(30)
    expect(client.load).toHaveBeenCalledTimes(2)
  })

  it('keeps the last chosen note and the order across page loads', async () => {
    const client = fakeClient(() => [note('a', 'Alpha'), note('b', 'Beta'), note('c', 'Gamma')])
    const { make } = rig(client)
    const first = make()
    await first.open()
    first.select('b')
    first.reorder(['c', 'b', 'a'])
    await tick(5)
    const second = make()
    await second.open()
    const view = second.getView()
    expect(view.kind === 'ready' && view.notes.map((n) => n.id)).toEqual(['c', 'b', 'a'])
    expect(view.kind === 'ready' && view.selectedId).toBe('b')
  })

  it('brings back notes unchanged: text, whitespace and stamps', async () => {
    const odd = note(
      'a',
      '  Spaced title ',
      '\n  Line one\n\n```code```\ttab  \n',
      '2026-12-18T10:30:00.123Z'
    )
    const client = fakeClient(() => [odd])
    const { make } = rig(client)
    await make().open()
    const second = make()
    await second.open()
    const view = second.getView()
    expect(view.kind === 'ready' && view.notes[0]).toMatchObject({
      title: odd.title,
      content: odd.content,
      updatedAt: odd.updatedAt,
      createdAt: odd.createdAt
    })
    expect(client.update).not.toHaveBeenCalled()
  })

  it('a quiet check does not replace the note that is held', async () => {
    let remote = [note('a', 'Alpha', 'one'), note('b', 'Beta')]
    const client = fakeClient(() => remote)
    const { make, clock } = rig(client)
    const engine = make()
    await engine.open()
    engine.hold(['a'])
    clock.now += 6 * 60_000
    remote = [
      note('a', 'Alpha', 'changed elsewhere', '2026-12-18T12:00:00Z'),
      note('b', 'Beta 2', '', '2026-12-18T12:00:00Z')
    ]
    await engine.check()
    const view = engine.getView()
    expect(view.kind === 'ready' && view.notes.map((n) => [n.title, n.content])).toEqual([
      ['Alpha', 'one'],
      ['Beta 2', '']
    ])
  })

  it('shows a note removed in the CRM as gone, and a new one as added', async () => {
    let remote = [note('a', 'Alpha'), note('b', 'Beta')]
    const client = fakeClient(() => remote)
    const { make } = rig(client)
    const engine = make()
    await engine.open()
    remote = [note('c', 'New'), note('a', 'Alpha')]
    await engine.check(true)
    const view = engine.getView()
    expect(view.kind === 'ready' && view.notes.map((n) => n.id)).toEqual(['c', 'a'])
  })

  it('never drops a note when the CRM answers a full page (it may hide notes)', async () => {
    const many = Array.from({ length: 100 }, (_, i) => note(`n${i}`, `Note ${i}`))
    let remote = many
    const client = fakeClient(() => remote)
    const { make } = rig(client)
    const engine = make()
    await engine.open()
    remote = [...many.slice(0, 99), note('x', 'other')]
    await engine.check(true)
    const view = engine.getView()
    expect(view.kind === 'ready' && view.notes.some((n) => n.id === 'n99')).toBe(true)
  })

  it('a failed check keeps showing the copy and says so; signed-out hides it', async () => {
    let mode: 'ok' | 'down' | 'out' = 'ok'
    const client = fakeClient(() => [note('a', 'Alpha')])
    client.load.mockImplementation(async () => {
      if (mode === 'down') {
        throw new NotesError('failed', 'down')
      }
      if (mode === 'out') {
        throw new NotesError('signed-out', 'out')
      }
      return { userId: 'u1', notes: [note('a', 'Alpha')] }
    })
    const { make } = rig(client)
    const engine = make()
    await engine.open()
    mode = 'down'
    await engine.check(true)
    expect(engine.getView()).toMatchObject({ kind: 'ready', checkError: 'failed' })
    mode = 'out'
    await engine.check(true)
    expect(engine.getView()).toEqual({ kind: 'failed', failure: 'signed-out' })
  })

  it("another person never sees the previous person's copy", async () => {
    let user: string | null = 'u1'
    const client = fakeClient(() => [])
    client.load.mockImplementation(async () => {
      if (!user) {
        throw new NotesError('signed-out', 'out')
      }
      return {
        userId: user,
        notes: [note(user === 'u1' ? 'a' : 'z', user === 'u1' ? 'Private A' : 'Own B')]
      }
    })
    const { make, db } = rig(client)
    const first = make()
    await first.open()
    expect((await db.readAll('u1')).notes.size).toBe(1)
    // the session ends, then somebody else signs in on the same device
    user = null
    await first.check(true)
    expect(first.getView()).toEqual({ kind: 'failed', failure: 'signed-out' })
    user = 'u2'
    const shown: string[] = []
    first.subscribe(
      (view) => view.kind === 'ready' && shown.push(...view.notes.map((n) => n.title))
    )
    await first.check(true)
    expect([...new Set(shown)]).toEqual(['Own B'])
    expect(first.getView()).toMatchObject({ kind: 'ready', userId: 'u2' })
    expect((await db.readAll('u1')).notes.size).toBe(0)
  })

  it('sign-out and a refused sign-in remove the copy', async () => {
    const client = fakeClient(() => [note('a', 'Alpha')])
    const { make, db } = rig(client)
    const engine = make()
    await engine.open()
    await engine.signOut()
    expect(client.signOut).toHaveBeenCalled()
    expect((await db.readAll('u1')).notes.size).toBe(0)
    expect(await db.readPointer()).toBeNull()
    await engine.open()
    await engine.refused()
    expect(engine.getView()).toEqual({ kind: 'failed', failure: 'signed-out' })
  })

  it('keeps no password or token in the copy', async () => {
    const client = fakeClient(() => [note('a', 'Alpha')])
    const { make, db } = rig(client)
    await make().open()
    const json = JSON.stringify([await db.readAll('u1'), await db.readPointer()])
    expect(json).not.toMatch(/password|token|cookie|secret/i)
  })

  it('a different identity hint never opens the copy', async () => {
    const client = fakeClient(() => [note('a', 'Alpha')])
    const db = createMemoryCopyDb()
    const mk = (hint: string): NotesEngine =>
      new NotesEngine(client, { openDb: async () => db, hint: () => hint, address: () => 'x' })
    await mk('one').open()
    const other = mk('two')
    await other.open()
    expect(client.load).toHaveBeenCalledTimes(2)
  })

  it('works without storage: falls back to a copy in memory', async () => {
    const client = fakeClient(() => [note('a', 'Alpha')])
    const engine = new NotesEngine(client, { openDb: async () => null })
    await engine.open()
    expect(engine.getView()).toMatchObject({ kind: 'ready' })
  })

  it('prefetch loads the copy once and respects the five minutes', async () => {
    const client = fakeClient(() => [note('a', 'Alpha')])
    const { make } = rig(client)
    const engine = make()
    await engine.prefetch()
    await engine.prefetch()
    expect(client.load).toHaveBeenCalledTimes(1)
    await engine.open()
    expect(client.load).toHaveBeenCalledTimes(1)
  })

  it('a prefetch that finds nobody signed in stays quiet', async () => {
    const client = fakeClient(() => [])
    client.load.mockRejectedValue(new NotesError('signed-out', 'x'))
    const engine = new NotesEngine(client, { openDb: async () => createMemoryCopyDb() })
    await engine.prefetch()
    expect(engine.getView()).toEqual({ kind: 'loading' })
  })
})
