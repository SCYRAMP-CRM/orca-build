import { describe, expect, it } from 'vitest'
import { createMemoryStorage } from './chat-layouts-memory'
import { createLocalLayoutsBackend } from './chat-layouts-backend'
import { classifyFailure, createChatLayoutsStore } from './chat-layouts-store'
import type { LayoutSnapshot } from './layout-model'

const CHAT_LAYOUTS_KEY = 'orca:chat-layouts:v1'

const tab = (n: number) => ({ worktreeId: `wt-${n}`, sessionId: `s-${n}`, tabId: `t-${n}` })
const snap = (...tabs: number[]): LayoutSnapshot => ({
  screens: [{ tabs: tabs.map(tab), activeIndex: 0 }]
})

/** One browser tab of one person: its own store over the browser's (shared) storage. */
function tabOf(mem: ReturnType<typeof createMemoryStorage>, person = 'ava') {
  const key = (base: string) => `${base}:${person}`
  const backend = createLocalLayoutsBackend(mem.storage, () => key(CHAT_LAYOUTS_KEY))
  return createChatLayoutsStore(backend, mem.storage, () => key('active'))
}

describe('saved layouts kept in the browser', () => {
  it('creates, renames, overrides, lists in order and deletes', async () => {
    const s = tabOf(createMemoryStorage())
    const made = await s.getState().create('  Morning   desk ', snap(1, 2))
    expect(made.ok && made.value.name).toBe('Morning desk')
    await s.getState().create('Review', snap(3))
    const id = s.getState().layouts[0]!.id
    await s.getState().rename(id, 'Desk')
    const over = await s.getState().override(id, snap(4))
    expect(over.ok && over.value.snapshot.screens[0]!.tabs).toHaveLength(2)
    expect(s.getState().layouts.map((l) => l.name)).toEqual(['Desk', 'Review'])
    expect(s.getState().layouts[0]!.snapshot.screens[0]!.tabs[0]!.sessionId).toBe('s-4')
    await s.getState().remove(id)
    await s.getState().remove(id)
    expect(s.getState().layouts.map((l) => l.name)).toEqual(['Review'])
  })

  it('keeps two people of one browser, and two browsers, apart, and keeps the list over a reload', async () => {
    const mem = createMemoryStorage()
    const ava = tabOf(mem, 'ava')
    const bo = tabOf(mem, 'bo')
    const other = tabOf(createMemoryStorage(), 'ava')
    await ava.getState().create('Ava only', snap(1))
    await bo.getState().load()
    await other.getState().load()
    expect(bo.getState().layouts).toEqual([])
    expect(other.getState().layouts).toEqual([])
    await bo.getState().create('Bo only', snap(2))
    const reloaded = tabOf(mem, 'ava')
    await reloaded.getState().load()
    expect(reloaded.getState().layouts.map((l) => l.name)).toEqual(['Ava only'])
    // The mark of the layout in use is the person's too.
    ava.getState().setActive(ava.getState().layouts[0]!.id)
    await reloaded.getState().load()
    expect(reloaded.getState().activeId).toBe(ava.getState().layouts[0]!.id)
    await bo.getState().load()
    expect(bo.getState().activeId).not.toBe(ava.getState().layouts[0]!.id)
  })

  it('two tabs saving different layouts keep both; a stale override is refused and the list refreshed', async () => {
    const mem = createMemoryStorage()
    const a = tabOf(mem)
    const b = tabOf(mem)
    await Promise.all([
      a.getState().create('From A', snap(1)),
      b.getState().create('From B', snap(2))
    ])
    await a.getState().load()
    expect(
      a
        .getState()
        .layouts.map((l) => l.name)
        .sort()
    ).toEqual(['From A', 'From B'])
    await b.getState().load()
    const id = a.getState().layouts[0]!.id
    await a.getState().override(id, snap(5))
    expect(await b.getState().override(id, snap(6))).toEqual({ ok: false, failure: 'conflict' })
    expect(
      b.getState().layouts.find((l) => l.id === id)!.snapshot.screens[0]!.tabs[0]!.sessionId
    ).toBe('s-5')
  })

  it('says so when the storage is full or blocked, changes nothing, and still reads what is there', async () => {
    const mem = createMemoryStorage()
    const s = tabOf(mem)
    await s.getState().create('Keep', snap(1))
    const id = s.getState().layouts[0]!.id
    mem.state.full = true
    expect(await s.getState().create('Lost', snap(2))).toEqual({ ok: false, failure: 'storage' })
    expect(await s.getState().override(id, snap(3))).toEqual({ ok: false, failure: 'storage' })
    expect(await s.getState().rename(id, 'X')).toEqual({ ok: false, failure: 'storage' })
    expect(await s.getState().remove(id)).toEqual({ ok: false, failure: 'storage' })
    expect(s.getState().layouts.map((l) => l.name)).toEqual(['Keep'])
    const fresh = tabOf(mem)
    await fresh.getState().load()
    expect(fresh.getState().layouts.map((l) => l.name)).toEqual(['Keep'])
    mem.state.blocked = true
    const blocked = tabOf(mem)
    await blocked.getState().load()
    expect(blocked.getState().status).toBe('failed')
    expect(await blocked.getState().create('No', snap(1))).toEqual({
      ok: false,
      failure: 'storage'
    })
    const none = createChatLayoutsStore(
      createLocalLayoutsBackend(null, () => 'k'),
      null,
      () => null
    )
    expect(await none.getState().create('No', snap(1))).toEqual({ ok: false, failure: 'storage' })
  })

  it('waits when the signed-in person is not known yet', async () => {
    const mem = createMemoryStorage()
    const s = createChatLayoutsStore(
      createLocalLayoutsBackend(mem.storage, () => null),
      mem.storage,
      () => null
    )
    expect(await s.getState().create('Early', snap(1))).toEqual({ ok: false, failure: 'wait' })
    expect(mem.data.size).toBe(0)
  })

  it('drops unreadable entries, survives corrupt data, refuses bad names and too many layouts', async () => {
    const mem = createMemoryStorage()
    mem.data.set(
      `${CHAT_LAYOUTS_KEY}:ava`,
      JSON.stringify({
        v: 1,
        layouts: [
          { id: 'x', name: '', snapshot: {} },
          { id: 'ok', name: 'Fine', snapshot: snap(1), rev: 3 }
        ]
      })
    )
    const s = tabOf(mem)
    await s.getState().load()
    expect(s.getState().layouts.map((l) => [l.id, l.rev])).toEqual([['ok', 3]])
    mem.data.set(`${CHAT_LAYOUTS_KEY}:ava`, '{not json')
    await s.getState().load()
    expect(s.getState().layouts).toEqual([])
    expect(await s.getState().create('   ', snap(1))).toEqual({ ok: false, failure: 'refused' })
    expect(await s.getState().create('a\u0007b', snap(1))).toEqual({
      ok: false,
      failure: 'refused'
    })
    expect(await s.getState().create('ok', { screens: [] })).toEqual({
      ok: false,
      failure: 'refused'
    })
    for (let i = 0; i < 50; i += 1) {
      expect((await s.getState().create(`L ${i}`, snap(1))).ok).toBe(true)
    }
    expect(await s.getState().create('Over', snap(1))).toEqual({ ok: false, failure: 'refused' })
  })

  it('classifies failures', () => {
    expect(classifyFailure({ code: 'request_key_conflict' })).toBe('conflict')
    expect(classifyFailure({ code: 'invalid_argument' })).toBe('refused')
    expect(classifyFailure({ code: 'identity' })).toBe('wait')
    expect(classifyFailure(new Error('x'))).toBe('storage')
  })
})
