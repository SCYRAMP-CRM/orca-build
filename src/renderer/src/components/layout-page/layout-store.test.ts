import { describe, expect, it } from 'vitest'
import {
  createLayoutStore,
  readSavedLayout,
  writeSavedLayout,
  type LayoutStorage
} from './layout-store'
import { LAYOUT_LEGACY_STORAGE_KEY, LAYOUT_STORAGE_KEY, defaultLayout } from './layout-model'

function memoryStorage(initial?: string): LayoutStorage & { value: string | null } {
  const box = { value: initial ?? null }
  return {
    get value() {
      return box.value
    },
    getItem: () => box.value,
    setItem: (_key: string, value: string) => {
      box.value = value
    }
  } as LayoutStorage & { value: string | null }
}

const ref = (worktreeId: string, sessionId: string) => ({
  worktreeId,
  sessionId,
  tabId: `t-${sessionId}`
})

const idsOf = (store: ReturnType<typeof createLayoutStore>, screen: number): (string | null)[] =>
  store.getState().screens[screen].tabs.map((tab) => tab?.sessionId ?? null)

describe('layout store', () => {
  it('saves every change and starts from what was saved', () => {
    const storage = memoryStorage()
    const store = createLayoutStore(storage)
    store.getState().changeCount(3)
    store.getState().showChat(ref('wt-a', 's1'))
    store.getState().focusPane(2)
    store.getState().showChat(ref('wt-b', 's2'))
    store.getState().addEmptyTab(2)
    const reopened = createLayoutStore(storage)
    expect(reopened.getState().count).toBe(3)
    expect(idsOf(reopened, 0)).toEqual(['s1'])
    expect(idsOf(reopened, 2)).toEqual(['s2', null])
    expect(reopened.getState().focusedIndex).toBe(2)
  })

  it('starts from the columns the first Layout button saved, one tab each', () => {
    const legacy = JSON.stringify({
      count: 2,
      panes: [null, ref('wt-b', 's2'), null, null, null, null],
      focusedIndex: 0
    })
    const storage = memoryStorage()
    storage.getItem = (key: string) => (key === LAYOUT_LEGACY_STORAGE_KEY ? legacy : null)
    const store = createLayoutStore(storage)
    expect(store.getState().count).toBe(2)
    expect(idsOf(store, 1)).toEqual(['s2'])
  })

  it('closes a tab without touching the others', () => {
    const store = createLayoutStore(memoryStorage())
    store.getState().showChat(ref('wt-a', 's1'))
    store.getState().openInNewTab(ref('wt-b', 's2'))
    store.getState().closeTab(0, 0)
    expect(idsOf(store, 0)).toEqual(['s2'])
  })

  it('hands what is on screen to saved layouts and shows one back', () => {
    const store = createLayoutStore(memoryStorage())
    store.getState().showChat(ref('wt-a', 's1'))
    store.getState().addEmptyTab(0)
    const snapshot = store.getState().currentSnapshot()
    expect(snapshot).toEqual({
      screens: [{ tabs: [ref('wt-a', 's1')], activeIndex: 0 }]
    })
    store.getState().applySnapshot({
      screens: [
        { tabs: [ref('wt-x', 'x')], activeIndex: 0 },
        { tabs: [ref('wt-y', 'y'), ref('wt-z', 'z')], activeIndex: 1 }
      ]
    })
    expect(store.getState().count).toBe(2)
    expect(idsOf(store, 1)).toEqual(['y', 'z'])
    expect(store.getState().screens[1].activeIndex).toBe(1)
    store.getState().applySnapshot(snapshot)
    expect(store.getState().count).toBe(1)
    expect(idsOf(store, 1)).toEqual([])
  })

  it('works when the browser store is missing, empty or broken', () => {
    expect(readSavedLayout(null)).toEqual(defaultLayout())
    expect(readSavedLayout(memoryStorage('not json'))).toEqual(defaultLayout())
    const throwing: LayoutStorage = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      }
    }
    expect(readSavedLayout(throwing)).toEqual(defaultLayout())
    expect(() => writeSavedLayout(defaultLayout(), throwing)).not.toThrow()
    const store = createLayoutStore(throwing)
    store.getState().showChat(ref('wt-a', 's1'))
    expect(idsOf(store, 0)).toEqual(['s1'])
  })

  it('writes under one key', () => {
    const storage = memoryStorage()
    createLayoutStore(storage).getState().changeCount(4)
    expect(storage.value).toContain('"count":4')
    expect(LAYOUT_STORAGE_KEY).toBe('orca:layout-screens:v1')
  })
})
