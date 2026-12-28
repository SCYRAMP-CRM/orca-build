import { describe, expect, it } from 'vitest'
import {
  cleanLayoutName,
  defaultLayoutName,
  layoutChatTitles,
  summarizeNames
} from './chat-layouts-model'

describe('chat layouts model', () => {
  it('fills a sensible name that is not taken', () => {
    expect(defaultLayoutName([], 'Layout')).toBe('Layout 1')
    expect(defaultLayoutName(['Layout 1', 'layout 2', 'Mine'], 'Layout')).toBe('Layout 3')
  })
  it('cleans a typed name', () => {
    expect(cleanLayoutName('  A   b ')).toBe('A b')
    expect(cleanLayoutName('   ')).toBeNull()
    expect(cleanLayoutName('x'.repeat(81))).toBeNull()
  })
  it('names the chats of a layout in screen order, null for a missing one', () => {
    const snapshot = {
      screens: [
        { tabs: [{ worktreeId: 'w', sessionId: 'a', tabId: '1' }], activeIndex: 0 },
        { tabs: [{ worktreeId: 'w', sessionId: 'b', tabId: '2' }], activeIndex: 0 }
      ]
    }
    const titles = new Map([['w\u0000a', 'Fix login']])
    expect(layoutChatTitles(snapshot, (k) => titles.get(k))).toEqual(['Fix login', null])
  })
  it('summarizes long lists', () => {
    expect(summarizeNames(['a', 'b', 'c', 'd', 'e'], 3)).toEqual({
      shown: ['a', 'b', 'c'],
      more: 2
    })
  })
})
