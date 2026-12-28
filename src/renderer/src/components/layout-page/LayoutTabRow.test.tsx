// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LayoutTabRow, type LayoutRowEntry, type LayoutTabRowActions } from './LayoutTabRow'

vi.mock('./use-layout-tab-info', () => ({
  useLayoutTabInfo: (ref: { sessionId: string }) => ({
    status: 'ready',
    tab: null,
    agent: null,
    bot: null,
    chat: null,
    label: `Chat ${ref.sessionId}`,
    agentName: null
  })
}))

const ref = (id: string) => ({ worktreeId: `wt-${id}`, sessionId: id, tabId: `t-${id}` })
const entries: LayoutRowEntry[] = [
  { screen: 0, index: 0, tab: ref('a') },
  { screen: 0, index: 1, tab: ref('b') },
  { screen: 0, index: 2, tab: null }
]

function actions(): LayoutTabRowActions {
  return { activate: vi.fn(), close: vi.fn(), add: vi.fn(), move: vi.fn() }
}

function mount(active: string | null, a: LayoutTabRowActions = actions()) {
  render(
    <LayoutTabRow
      entries={entries}
      activeKey={active}
      screenIndex={0}
      screenCount={2}
      actions={a}
    />
  )
  return a
}

afterEach(cleanup)

describe('layout tab row', () => {
  it('is a tab list with one tab in use, an empty tab called New tab, and a plus', () => {
    mount('0:1')
    expect(screen.getByRole('tablist')).toBeTruthy()
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false'])
    expect(tabs[2].textContent).toContain('New tab')
    // Only the open tab is in the Tab order; arrow keys move between the others.
    expect(tabs.map((tab) => tab.tabIndex)).toEqual([-1, 0, -1])
    expect(document.querySelector('[data-layout-add-tab]')).not.toBeNull()
  })

  it('keeps one tab in the Tab order even when none is open (a terminal was opened by hand)', () => {
    mount(null)
    expect(screen.getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([0, -1, -1])
  })

  it('presses open a tab; the close button only closes and does not open it', () => {
    const a = mount('0:0')
    fireEvent.click(screen.getAllByRole('tab')[1])
    expect(a.activate).toHaveBeenCalledWith(entries[1])
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove tab from layout' })[1])
    expect(a.close).toHaveBeenCalledWith(entries[1])
    expect(a.activate).toHaveBeenCalledTimes(1)
  })

  it('works from the keyboard: arrows move, Enter opens, Delete closes, Alt+arrow reorders', () => {
    const a = mount('0:0')
    const first = screen.getAllByRole('tab')[0]
    first.focus()
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(screen.getAllByRole('tab')[1])
    fireEvent.keyDown(document.activeElement as Element, { key: 'Enter' })
    expect(a.activate).toHaveBeenCalledWith(entries[1])
    fireEvent.keyDown(document.activeElement as Element, { key: 'Delete' })
    expect(a.close).toHaveBeenCalledWith(entries[1])
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight', altKey: true })
    expect(a.move).toHaveBeenCalledWith(entries[1], 0, 2)
  })

  it('the plus adds a tab on its screen', () => {
    const a = mount('0:0')
    fireEvent.click(document.querySelector('[data-layout-add-tab]') as Element)
    expect(a.add).toHaveBeenCalledWith(0)
  })

  it('a dragged tab dropped on another tab moves there', () => {
    const a = mount('0:0')
    const data = new Map<string, string>()
    const dataTransfer = {
      types: ['application/x-orca-layout-tab'],
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? '',
      effectAllowed: ''
    }
    const tabs = screen.getAllByRole('tab')
    fireEvent.dragStart(tabs[0], { dataTransfer })
    fireEvent.dragOver(tabs[1], { dataTransfer })
    fireEvent.drop(tabs[1], { dataTransfer })
    expect(a.move).toHaveBeenCalledWith(expect.objectContaining({ screen: 0, index: 0 }), 0, 1)
  })
})
