import { describe, expect, it } from 'vitest'
import { crm, device, note, ready, tick, type Fake } from './notes-test-crm'

type Order = 'phone-first' | 'pc-first'
type Mode = 'online' | 'second-offline' | 'both-offline'

/** One note edited on two devices with separate storage, each from the copy it had before the other changed. */
async function run(order: Order, mode: Mode) {
  const { state, client } = crm()
  const clock = { now: 1_000_000 }
  const phone = device(client, clock)
  const pc = device(client, clock)
  await phone.open()
  await pc.open()
  clock.now += 30_000 // within five minutes, past the moment of the last look
  const [first, second] = order === 'phone-first' ? [phone, pc] : [pc, phone]
  const words = { first: 'words typed first', second: 'words typed second' }
  if (mode === 'online') {
    first.edit('a', { title: 'Alpha', content: words.first })
    await first.flush()
    clock.now += 20_000
    second.edit('a', { title: 'Alpha', content: words.second })
    await second.flush()
  } else if (mode === 'second-offline') {
    state.readsDown = true
    state.writesDown = true
    second.edit('a', { title: 'Alpha', content: words.second })
    await second.flush()
    expect(ready(second).save.state).toBe('waiting')
    state.readsDown = false
    state.writesDown = false
    first.edit('a', { title: 'Alpha', content: words.first })
    await first.flush()
    clock.now += 20_000
    await second.flush()
  } else {
    state.readsDown = true
    state.writesDown = true
    first.edit('a', { title: 'Alpha', content: words.first })
    second.edit('a', { title: 'Alpha', content: words.second })
    await first.flush()
    await second.flush()
    state.readsDown = false
    state.writesDown = false
    clock.now += 20_000
    await first.flush()
    clock.now += 20_000
    await second.flush()
  }
  // both devices finish: everything sent, then a look at the CRM
  await phone.flush()
  await pc.flush()
  clock.now += 400_000
  await phone.check(true)
  await pc.check(true)
  await phone.flush()
  await pc.flush()
  return { state, client, phone, pc, words }
}

describe('no text is lost when two devices edit one note from copies of different age', () => {
  const orders: Order[] = ['phone-first', 'pc-first']
  const modes: Mode[] = ['online', 'second-offline', 'both-offline']
  for (const order of orders) {
    for (const mode of modes) {
      it(`${order}, ${mode}`, async () => {
        const { state, phone, pc, words } = await run(order, mode)
        const crmTexts = state.notes.map((n) => n.content)
        expect(crmTexts).toContain(words.first)
        expect(crmTexts).toContain(words.second)
        // the note keeps one text and the other is a separate, marked note: three notes, no more
        expect(state.notes).toHaveLength(3)
        expect(state.notes.filter((n) => n.title.includes('(copy from this device)'))).toHaveLength(
          1
        )
        // both devices end up showing exactly what the CRM holds
        const shown = (e: typeof phone): string[] =>
          ready(e)
            .notes.map((n) => `${n.title}|${n.content}`)
            .sort()
        const held = state.notes.map((n) => `${n.title}|${n.content}`).sort()
        expect(shown(phone)).toEqual(held)
        expect(shown(pc)).toEqual(held)
        expect(ready(phone).save.pending).toBe(0)
        expect(ready(pc).save.pending).toBe(0)
      })
    }
  }

  it('sends nothing over a note changed elsewhere: the CRM text is never replaced by the old copy', async () => {
    const { state, client } = crm()
    const clock = { now: 1_000_000 }
    const phone = device(client, clock)
    const pc = device(client, clock)
    await phone.open()
    await pc.open()
    clock.now += 30_000
    phone.edit('a', { title: 'Alpha', content: 'phone text' })
    await phone.flush()
    clock.now += 20_000
    pc.edit('a', { title: 'Alpha', content: 'pc text' })
    await pc.flush()
    expect(state.calls.filter((c) => c.startsWith('update'))).toEqual(['update:a:phone text'])
    expect(state.notes.find((n) => n.id === 'a')?.content).toBe('phone text')
  })

  it('costs one extra look per editing session, none for later sends of the session', async () => {
    const { state, client } = crm()
    const clock = { now: 1_000_000 }
    const pc = device(client, clock)
    await pc.open()
    clock.now += 30_000
    const loads = (): number => state.calls.filter((c) => c === 'load').length
    const before = loads()
    pc.edit('a', { title: 'Alpha', content: 'one' })
    await pc.flush()
    expect(loads()).toBe(before + 1)
    for (const text of ['two', 'three', 'four']) {
      clock.now += 10_000
      pc.edit('a', { title: 'Alpha', content: text })
      await pc.flush()
    }
    expect(loads()).toBe(before + 1)
    expect(state.calls.filter((c) => c.startsWith('update')).length).toBe(4)
    // a new session after a quiet minute looks again
    clock.now += 120_000
    pc.edit('a', { title: 'Alpha', content: 'five' })
    await pc.flush()
    expect(loads()).toBe(before + 2)
  })

  it('does not send when the look fails: the change waits', async () => {
    const { state, client } = crm()
    const clock = { now: 1_000_000 }
    const pc = device(client, clock)
    await pc.open()
    clock.now += 30_000
    state.readsDown = true
    pc.edit('a', { title: 'Alpha', content: 'unverified' })
    await pc.flush()
    expect(state.calls.some((c) => c.startsWith('update'))).toBe(false)
    expect(ready(pc).save).toMatchObject({ state: 'waiting' })
    state.readsDown = false
    await pc.flush()
    expect(state.notes.find((n) => n.id === 'a')?.content).toBe('unverified')
  })

  it('a note opened for editing shows the newer text first when the last look is a few seconds old', async () => {
    const { state, client } = crm()
    const clock = { now: 1_000_000 }
    const pc = device(client, clock)
    await pc.open()
    state.notes[0] = {
      ...state.notes[0],
      content: 'changed on the phone',
      updatedAt: '2026-12-20T00:00:00Z'
    }
    clock.now += 3000
    pc.noteOpened()
    await tick(5)
    expect(ready(pc).notes[0].content).toBe('first')
    clock.now += 8000
    pc.noteOpened()
    await tick(20)
    expect(ready(pc).notes[0].content).toBe('changed on the phone')
  })
})

describe('a notebook of more than one page', () => {
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => note(`n${i}`, `Note ${i}`, `t${i}`))

  it('shows the first page, says how many there are, and loads more only when asked', async () => {
    const { state, client } = crm(many(250))
    const clock = { now: 1_000_000 }
    const pc = device(client, clock)
    await pc.open()
    expect(ready(pc).notes).toHaveLength(100)
    expect(ready(pc).more).toEqual({ remaining: 150 })
    client.load.mockClear()
    await pc.loadMore()
    // only the next page is read, not the pages already shown
    expect(client.load).toHaveBeenCalledWith({ pages: 1, fromPage: 2 })
    expect(ready(pc).notes).toHaveLength(200)
    expect(ready(pc).notes[100].id).toBe('n100')
    expect(ready(pc).more).toEqual({ remaining: 50 })
    await pc.loadMore()
    expect(ready(pc).notes).toHaveLength(250)
    expect(ready(pc).more).toBeNull()
    // the next look reads as many pages as are shown, no more
    client.load.mockClear()
    clock.now += 400_000
    await pc.check()
    expect(client.load).toHaveBeenCalledWith({ pages: 3 })
    expect(state.notes).toHaveLength(250)
  })

  it('never deletes a note it did not read, and removes one that is gone when all pages were read', async () => {
    const { state, client } = crm(many(150))
    const clock = { now: 1_000_000 }
    const pc = device(client, clock)
    await pc.open()
    expect(ready(pc).notes).toHaveLength(100)
    state.notes = state.notes.filter((n) => n.id !== 'n3' && n.id !== 'n120')
    clock.now += 400_000
    await pc.check()
    // not all pages were read, so a missing note proves nothing: it stays
    expect(ready(pc).notes.some((n) => n.id === 'n3')).toBe(true)
    await pc.loadMore()
    expect(ready(pc).more).toBeNull()
    // the next look reads every page, so now a missing note does prove it is gone
    clock.now += 400_000
    await pc.check()
    expect(ready(pc).notes.some((n) => n.id === 'n3')).toBe(false)
    expect(ready(pc).notes).toHaveLength(148)
  })

  it('a note beyond the first page can be edited and is sent', async () => {
    const { state, client } = crm(many(150))
    const clock = { now: 1_000_000 }
    const pc = device(client, clock)
    await pc.open()
    await pc.loadMore()
    clock.now += 30_000
    pc.edit('n120', { title: 'Note 120', content: 'edited far down' })
    await pc.flush()
    expect(state.notes.find((n) => n.id === 'n120')?.content).toBe('edited far down')
  })
})

export type { Fake }
