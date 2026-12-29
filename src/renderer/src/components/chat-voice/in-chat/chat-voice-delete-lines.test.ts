// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { chatOfKey, deleteSavedLines, type DeleteLinesPorts } from './chat-voice-delete-lines'
import { forgetHistoryUpTo } from './chat-voice-in-chat-history'
import { clearedAtOf, mergeSavedLines, SAVED_LINES_DELETE_CAPABILITY } from './chat-voice-saved-lines'

beforeEach(() => window.localStorage.clear())

const ports = (over: Partial<DeleteLinesPorts> = {}): DeleteLinesPorts => ({
  supports: vi.fn(async () => true),
  call: vi.fn(async () => ({ removed: 3, clearedAt: 100 })),
  ...over
})

describe('deleting the saved call text', () => {
  it('turns a chat key back into where the chat is', () => {
    expect(chatOfKey('local:abc')).toEqual({ sessionId: 'abc', target: { kind: 'local' } })
    expect(chatOfKey('env-1:s:2')).toEqual({
      sessionId: 's:2',
      target: { kind: 'environment', environmentId: 'env-1' }
    })
    expect(chatOfKey('nonsense')).toBeNull()
    expect(chatOfKey('local:')).toBeNull()
  })

  it('asks every chat’s own server once, and reports all as deleted', async () => {
    const p = ports()
    const result = await deleteSavedLines(['local:a', 'env-1:b', 'local:a'], p)
    expect(result).toEqual({
      deleted: ['local:a', 'env-1:b'],
      clearedAt: { 'local:a': 100, 'env-1:b': 100 },
      notDeleted: []
    })
    expect(p.call).toHaveBeenCalledTimes(2)
    expect(p.call).toHaveBeenCalledWith({ kind: 'local' }, 'chatVoiceLines.delete', { sessionId: 'a' })
    expect(p.supports).toHaveBeenCalledWith({ kind: 'local' }, SAVED_LINES_DELETE_CAPABILITY)
  })

  it('says so when a colleague’s device is refused: the chat is reported as not deleted, the others still go', async () => {
    const p = ports({
      call: vi.fn(async (target) => {
        if (target.kind === 'environment') {
          throw new Error('not-shared')
        }
        return { removed: 1, clearedAt: 5 }
      })
    })
    expect(await deleteSavedLines(['local:a', 'env-1:b'], p)).toEqual({
      deleted: ['local:a'],
      clearedAt: { 'local:a': 5 },
      notDeleted: ['env-1:b']
    })
  })

  it('does not call a server that has no delete, and reports the chat', async () => {
    const p = ports({ supports: vi.fn(async () => false) })
    expect(await deleteSavedLines(['local:a'], p)).toEqual({
      deleted: [],
      clearedAt: {},
      notDeleted: ['local:a']
    })
    expect(p.call).not.toHaveBeenCalled()
  })

  it('a second device of the owner sees the cleared time and shows nothing from before it', () => {
    const answer = { lines: [{ who: 'you', text: 'old', at: 90 }], clearedAt: 100 }
    const copyOnTheOtherDevice = [{ who: 'voice' as const, text: 'older', at: 80 }]
    expect(mergeSavedLines(copyOnTheOtherDevice, [], clearedAtOf(answer))).toEqual([])
  })

  it('after a reload the device’s own copy loses what is at or before the cleared time, and only that', () => {
    const history = {
      'local:a': [
        { who: 'you' as const, text: 'old', at: 90 },
        { who: 'you' as const, text: 'later', at: 120 }
      ],
      'local:b': [{ who: 'you' as const, text: 'other chat', at: 50 }]
    }
    const next = forgetHistoryUpTo(history, 'local:a', 100)
    expect(next['local:a'].map((turn) => turn.text)).toEqual(['later'])
    expect(next['local:b']).toBe(history['local:b'])
    expect(forgetHistoryUpTo(next, 'local:a', 100)).toBe(next)
    expect(forgetHistoryUpTo(next, 'local:zzz', 100)).toBe(next)
    expect(JSON.parse(window.localStorage.getItem(window.localStorage.key(0) ?? '') ?? '{}')).toBeTruthy()
  })
})
