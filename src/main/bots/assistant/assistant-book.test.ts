import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let dir = ''
vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => dir })
}))

import {
  ALERTED_KEEP,
  dequeueAssistantStart,
  enqueueAssistantStart,
  markWorkerFree,
  readAssistantBook,
  readAssistantQueue,
  updateAssistantBook
} from './assistant-book'

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-book-'))
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(dir, { recursive: true, force: true })
})

const entry = (id: string) => ({
  id,
  callerSessionId: 's',
  params: { spec: 'x' },
  itemUid: null,
  item: null,
  title: id,
  at: 1,
  tries: 0
})

describe('assistant book', () => {
  it('is empty when there is no file', () => {
    expect(readAssistantBook()).toEqual({
      v: 1,
      instances: [],
      jobs: [],
      queue: [],
      free: [],
      alerted: [],
      usedYes: [],
      holds: [],
      armedAt: null
    })
  })

  it('keeps the queue across a restart (a second read)', () => {
    enqueueAssistantStart(entry('a'))
    enqueueAssistantStart(entry('b'))
    enqueueAssistantStart(entry('a'))
    expect(readAssistantQueue().map((queued) => queued.id)).toEqual(['b', 'a'])
    expect(dequeueAssistantStart('b')?.id).toBe('b')
    expect(dequeueAssistantStart('b')).toBeNull()
    expect(readAssistantQueue().map((queued) => queued.id)).toEqual(['a'])
  })

  it('an unreadable file is kept aside, the book starts empty, one line is logged', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    writeFileSync(join(dir, 'assistant-book.json'), '{not json', 'utf8')
    expect(readAssistantBook().queue).toEqual([])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(
      readdirSync(dir).some((name) => name.startsWith('assistant-book.json.unreadable-'))
    ).toBe(true)
    enqueueAssistantStart(entry('a'))
    expect(readAssistantQueue()).toHaveLength(1)
  })

  it('a file of another shape is kept aside too', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    writeFileSync(join(dir, 'assistant-book.json'), '{"v":2}', 'utf8')
    expect(readAssistantBook().instances).toEqual([])
  })

  it('drops bad entries and keeps good ones', () => {
    writeFileSync(
      join(dir, 'assistant-book.json'),
      JSON.stringify({
        v: 1,
        instances: [{ sessionId: 's1', name: 'Home 2' }, { name: 'no id' }],
        jobs: [5],
        free: [{ dispatchId: 'd' }]
      }),
      'utf8'
    )
    const book = readAssistantBook()
    expect(book.instances.map((i) => i.sessionId)).toEqual(['s1'])
    expect(book.jobs).toEqual([])
    expect(book.free.map((f) => f.dispatchId)).toEqual(['d'])
  })

  it('keeps only the newest alerts and marks a worker free once', () => {
    updateAssistantBook((book) => {
      for (let i = 0; i < ALERTED_KEEP + 20; i += 1) {
        book.alerted.push({ key: `k${i}`, at: i })
      }
    })
    const book = readAssistantBook()
    expect(book.alerted).toHaveLength(ALERTED_KEEP)
    expect(book.alerted.at(-1)?.key).toBe(`k${ALERTED_KEEP + 19}`)
    markWorkerFree('d1')
    markWorkerFree('d1')
    expect(readAssistantBook().free).toHaveLength(1)
    expect(readFileSync(join(dir, 'assistant-book.json'), 'utf8').endsWith('\n')).toBe(true)
  })
})
