import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let dir = ''
vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => dir })
}))

import { readAssistantBook, updateAssistantBook } from './assistant-book'
import {
  type GiveEdges,
  type HomeRow,
  type InstanceEdges,
  MAX_MADE_INSTANCES,
  findHome,
  giveJob,
  listInstances,
  newInstance,
  owesNudge
} from './assistant-instances'
import { botItemOwnerMailTarget } from './assistant-job-mail'

const homes: HomeRow[] = [
  { sessionId: 'h1', ordinal: 1, main: true, name: 'Home' },
  { sessionId: 'h2', ordinal: 2, main: false, name: 'Home 2' }
]
const open = new Set<string>()

function edges(list: HomeRow[] = homes): InstanceEdges & { added: string[] } {
  const added: string[] = []
  return {
    added,
    homes: async () => list,
    addHome: async (name) => {
      added.push(name)
      const row = {
        sessionId: `h${list.length + added.length}`,
        ordinal: list.length + added.length,
        main: false,
        name: `Home ${list.length + added.length} (${name})`
      }
      return row
    },
    itemOpen: async (uid) => open.has(uid),
    book: readAssistantBook,
    updateBook: updateAssistantBook
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-inst-'))
  open.clear()
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('instances', () => {
  it('a new instance has the right name and is in the book', async () => {
    const made = await newInstance(edges(), { name: 'Emails', subject: 'Emails' })
    expect(made).toMatchObject({ reused: false, name: 'Home 3 (Emails)' })
    expect(readAssistantBook().instances[0]).toMatchObject({
      subject: 'Emails',
      madeByAssistant: true
    })
  })
  it('the same subject twice gives one', async () => {
    const e = edges()
    await newInstance(e, { name: 'Emails', subject: 'Emails' })
    const again = await newInstance(e, { name: 'Mail', subject: ' emails ' })
    expect(again.reused).toBe(true)
    expect(e.added).toEqual(['Emails'])
  })
  it('refuses the sixth', async () => {
    const e = edges()
    for (let i = 0; i < MAX_MADE_INSTANCES; i += 1) {
      await newInstance(e, { name: `N${i}`, subject: `S${i}` })
    }
    await expect(newInstance(e, { name: 'Six', subject: 'Six' })).rejects.toThrow(
      /the most there can be/
    )
  })
  it('lists every Home with open jobs and busy or free', async () => {
    updateAssistantBook((book) => {
      book.jobs.push(
        { itemUid: 'i1', instanceSessionId: 'h2', at: 1, nudges: 0 },
        { itemUid: 'i2', instanceSessionId: 'h2', at: 1, nudges: 0 }
      )
    })
    open.add('i1')
    const rows = await listInstances(edges())
    expect(rows.map((r) => [r.name, r.openJobs, r.state])).toEqual([
      ['Home', 0, 'free'],
      ['Home 2', 1, 'busy']
    ])
  })
})

describe('finding a Home', () => {
  it('by number, name, subject or id; ambiguous is none', async () => {
    const book = readAssistantBook()
    expect(findHome(homes, book, 'Home 2')?.sessionId).toBe('h2')
    expect(findHome(homes, book, '2')?.sessionId).toBe('h2')
    expect(findHome(homes, book, 'h1')?.sessionId).toBe('h1')
    expect(findHome(homes, book, 'nothing')).toBeNull()
  })
})

describe('a job to Home 2', () => {
  function give(over: Partial<GiveEdges> = {}) {
    const calls: string[] = []
    const e: GiveEdges = {
      homes: async () => homes,
      book: readAssistantBook,
      updateBook: updateAssistantBook,
      openItem: async () => ({
        uid: 'u12',
        number: 12,
        title: 'Sort the mail',
        doneMeans: 'inbox is empty'
      }),
      setWorking: async () => {
        calls.push('working')
      },
      handOver: async (_s, subject, body) => {
        calls.push(`handoff:${subject}`)
        calls.push(body)
      },
      needsHold: (s) => calls.push(`hold:${s}`),
      ...over
    }
    return { e, calls }
  }
  it('goes to In progress, is written in the book, and one handoff goes out with the plan’s words', async () => {
    const { e, calls } = give()
    const result = await giveJob(e, { instance: 'Home 2', item: '12', text: 'Sort it.' })
    expect(result).toMatchObject({ gave: true, item: 12, first: true })
    expect(readAssistantBook().jobs).toMatchObject([
      { itemUid: 'u12', instanceSessionId: 'h2', nudges: 0 }
    ])
    expect(calls).toContain('working')
    expect(calls).toContain('hold:h2')
    const body = calls.find((c) => c.startsWith('The Assistant gives you item #12')) ?? ''
    expect(body).toContain('Done means: inbox is empty')
    expect(body).toContain('start workers for the work with `start_worker` and item 12')
    expect(body).toContain('Your owner does not read this chat.')
  })
  it('retries the first job with its original delivery ID after a store failure', async () => {
    const ids: string[] = []
    let writes = 0
    const { e } = give({
      setWorking: async () => {
        if (++writes === 1) {
          throw new Error('store unavailable')
        }
      },
      handOver: async (_home, _subject, body, _item, id) => {
        expect(body).toContain('The Assistant gives you item')
        ids.push(id)
      }
    })
    const input = { instance: '2', item: '12', text: 'Sort it.' }
    await expect(giveJob(e, input)).rejects.toThrow('store unavailable')
    const pending = readAssistantBook().jobs[0]?.pendingDelivery
    expect(pending).toBeTruthy()
    expect(ids).toEqual([])
    await expect(giveJob(e, input)).resolves.toMatchObject({ first: true })
    expect(ids).toEqual([pending])
    expect(readAssistantBook().jobs[0]).not.toHaveProperty('pendingDelivery')
  })

  it('admits only one Home when two assignments race for an item', async () => {
    const { e, calls } = give()
    const results = await Promise.allSettled(
      ['1', '2'].map((instance) => giveJob(e, { instance, item: '12', text: 'Sort it.' }))
    )
    expect(results.filter((row) => row.status === 'fulfilled')).toHaveLength(1)
    expect(calls.filter((call) => call.startsWith('handoff:'))).toHaveLength(1)
  })

  it('a second give of the same item is a change, not a second job', async () => {
    const { e, calls } = give()
    await giveJob(e, { instance: '2', item: '12', text: 'Sort it.' })
    calls.length = 0
    const again = await giveJob(e, { instance: '2', item: '12', text: 'Also archive.' })
    expect(again.first).toBe(false)
    expect(readAssistantBook().jobs).toHaveLength(1)
    expect(calls).not.toContain('working')
    expect(calls.some((c) => c.startsWith('A change to item #12'))).toBe(true)
  })
  it('refuses an unknown Home and an item already with another instance', async () => {
    const { e } = give()
    await expect(giveJob(e, { instance: 'Mars', item: '12', text: 'x' })).rejects.toThrow(
      /No instance or Home/
    )
    await giveJob(e, { instance: '2', item: '12', text: 'x' })
    await expect(giveJob(e, { instance: '1', item: '12', text: 'x' })).rejects.toThrow(
      /already with another/
    )
  })
})

describe('where the owner’s answer goes, and the nudges', () => {
  const change = (kind: string, uid: string) => ({ event: { actor: { kind } }, item: { uid } })
  it('the owner’s change to a given item goes to the instance; the instance’s own goes to the Assistant', () => {
    updateAssistantBook((book) => {
      book.jobs.push({ itemUid: 'u12', instanceSessionId: 'h2', at: 1, nudges: 0 })
    })
    expect(botItemOwnerMailTarget([change('owner', 'u12')])).toBe('h2')
    expect(botItemOwnerMailTarget([change('bot', 'u12')])).toBeNull()
    expect(botItemOwnerMailTarget([change('owner', 'other')])).toBeNull()
  })
  it('a silent instance is nudged twice, only when in progress with nothing running', () => {
    const idle = { status: 'working' as const, hasWork: false }
    expect(owesNudge({ nudges: 0 }, idle)).toBe(true)
    expect(owesNudge({ nudges: 1 }, idle)).toBe(true)
    expect(owesNudge({ nudges: 2 }, idle)).toBe(false)
    expect(owesNudge({ nudges: 0 }, { status: 'working', hasWork: true })).toBe(false)
    expect(owesNudge({ nudges: 0 }, { status: 'needs_you', hasWork: false })).toBe(false)
    expect(owesNudge({ nudges: 0 }, { status: 'waiting', hasWork: false })).toBe(false)
  })
})
