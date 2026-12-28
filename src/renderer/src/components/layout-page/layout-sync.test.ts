import { describe, expect, it } from 'vitest'
import { stateFromSnapshot, type LayoutState } from './layout-model'
import { activateTab, addEmptyTab, closeTab, moveTab, showChat } from './layout-ops'
import { chatToShowInApp, ordinaryPlacement, type OpenSurface } from './layout-sync'
import { markNextChatOpenInNewTab, takeNewTabIntent } from './open-layout-chat'

const ref = (id: string) => ({
  worktreeId: `wt-${id}`,
  sessionId: id,
  tabId: `agent-session:${id}`
})
const chat = (id: string): OpenSurface => ({ kind: 'chat', chat: ref(id) })

function layoutOf(screens: string[][], focused = 0): LayoutState {
  return stateFromSnapshot(
    { screens: screens.map((ids) => ({ tabs: ids.map(ref), activeIndex: 0 })) },
    focused
  )
}

describe('where the app view is drawn', () => {
  it('draws the app view in the screen whose tab in use is the open chat, so a chat is drawn once', () => {
    const state = layoutOf([['a', 'b'], ['c']])
    expect(ordinaryPlacement(state, chat('a'), false)).toEqual({ screen: 0, visible: true })
    expect(ordinaryPlacement(state, chat('c'), false)).toEqual({ screen: 1, visible: true })
  })

  it('keeps the app view out of sight when its chat is not the tab in use anywhere', () => {
    const state = activateTab(layoutOf([['a', 'b'], ['c']]), 0, 1)
    // The app still has "a" open, but screen 1 now shows "b".
    expect(ordinaryPlacement(state, chat('a'), false).visible).toBe(false)
    expect(ordinaryPlacement(state, chat('zzz'), false).visible).toBe(false)
  })

  it('always draws it on one screen (phone), and when the owner opened a terminal by hand', () => {
    const state = layoutOf([['a'], ['c']], 1)
    expect(ordinaryPlacement(state, chat('a'), true)).toEqual({ screen: 1, visible: true })
    // ...except while an empty tab (the plus) is the one in use: its picker is drawn instead.
    expect(ordinaryPlacement(addEmptyTab(state, 1), chat('a'), true)).toEqual({
      screen: 1,
      visible: false
    })
    expect(ordinaryPlacement(state, { kind: 'other' }, false)).toEqual({ screen: 1, visible: true })
    expect(ordinaryPlacement(state, { kind: 'none' }, false).visible).toBe(true)
    // An empty tab in use shows its picker even when the app has no chat open.
    expect(ordinaryPlacement(addEmptyTab(state, 1), { kind: 'none' }, false).visible).toBe(false)
    expect(ordinaryPlacement(addEmptyTab(state, 1), { kind: 'other' }, false).visible).toBe(false)
  })
})

describe('what the app opens to match the layout', () => {
  it('nothing when they agree, and never takes a terminal away', () => {
    const state = layoutOf([['a'], ['c']])
    expect(chatToShowInApp(state, chat('a'), false)).toBeNull()
    expect(chatToShowInApp(state, chat('c'), false)).toBeNull()
    expect(chatToShowInApp(state, { kind: 'other' }, false)).toBeNull()
  })

  it('a pressed tab on the screen showing the app view brings the app along', () => {
    const state = activateTab(layoutOf([['a', 'b'], ['c']]), 0, 1)
    expect(chatToShowInApp(state, chat('a'), false)?.sessionId).toBe('b')
  })

  it('a tab pressed on the other screen leaves the app view where it is', () => {
    const state = activateTab(
      layoutOf([
        ['a', 'b'],
        ['c', 'd']
      ]),
      1,
      1
    )
    expect(chatToShowInApp(state, chat('a'), false)).toBeNull()
  })

  it('a closed or moved tab shows its neighbour in the app view', () => {
    const closed = closeTab(layoutOf([['a', 'b']]), 0, 0)
    expect(chatToShowInApp(closed, chat('a'), false)?.sessionId).toBe('b')
    // A tab moved to the other screen does not disturb the app view while its own chat is still the tab in use.
    const away = moveTab(layoutOf([['a', 'b'], ['c']]), 0, 1, 1, 0)
    expect(chatToShowInApp(away, chat('a'), false)).toBeNull()
    // A tab moved in front of the app view's chat takes its place there, so the app follows.
    const into = moveTab(layoutOf([['a'], ['c']]), 1, 0, 0, 0)
    expect(chatToShowInApp(into, chat('a'), false)?.sessionId).toBe('c')
  })

  it('an empty screen or an empty tab leaves nothing to open', () => {
    expect(chatToShowInApp(layoutOf([[]]), chat('a'), false)).toBeNull()
    expect(chatToShowInApp(addEmptyTab(layoutOf([['a']]), 0), chat('a'), false)).toBeNull()
  })

  it("opens the layout's tab when the app has nothing open, and on a phone follows the tab pressed", () => {
    expect(chatToShowInApp(layoutOf([['a']]), { kind: 'none' }, false)?.sessionId).toBe('a')
    const state = activateTab(layoutOf([['a'], ['c']]), 1, 0)
    expect(chatToShowInApp(state, chat('a'), true)?.sessionId).toBe('c')
  })

  it('a chat opened from anywhere then agrees with the layout straight away', () => {
    const open = chat('z')
    const state = showChat(layoutOf([['a', 'b'], ['c']]), ref('z'))
    expect(ordinaryPlacement(state, open, false)).toEqual({ screen: 0, visible: true })
    expect(chatToShowInApp(state, open, false)).toBeNull()
  })
})

describe('"Open in new tab"', () => {
  it('is used up by the chat it was asked for, and only briefly', () => {
    markNextChatOpenInNewTab(
      { chatSessionId: 'home-1' },
      { chatId: 'placeholder', origin: 'home' },
      1000
    )
    expect(takeNewTabIntent('other', 1500)).toBe(false)
    expect(takeNewTabIntent('home-1', 2000)).toBe(true)
    expect(takeNewTabIntent('home-1', 2100)).toBe(false)
    markNextChatOpenInNewTab({}, { chatId: 'c1', origin: 'side' }, 1000)
    expect(takeNewTabIntent('c1', 20000)).toBe(false)
  })
})
