// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Toast = { message: string; action?: { label: string; onClick: () => void } }
const { mem, toasts } = await vi.hoisted(async () => {
  const { createMemoryStorage } = await import('./chat-layouts-memory')
  return { mem: createMemoryStorage(), toasts: [] as Toast[] }
})
const KEY = 'layouts-of-this-test'
const peek = (): {
  id: string
  name: string
  snapshot: { screens: { tabs: { sessionId: string }[] }[] }
}[] => JSON.parse(mem.data.get(KEY) ?? '{"layouts":[]}').layouts

vi.mock('sonner', () => ({
  toast: Object.assign(
    (message: string, options?: { action?: { label: string; onClick: () => void } }) => {
      toasts.push({ message, action: options?.action })
    },
    { error: (message: string) => toasts.push({ message }) }
  )
}))
vi.mock('./chat-layouts-local', async () => {
  const { createChatLayoutsStore } = await import('./chat-layouts-store')
  const { createLocalLayoutsBackend } = await import('./chat-layouts-backend')
  return {
    useChatLayoutsStore: createChatLayoutsStore(
      createLocalLayoutsBackend(mem.storage, () => KEY),
      mem.storage,
      () => 'active-of-this-test'
    )
  }
})
vi.mock('./use-layout-chats', () => ({
  useLayoutChats: () => [
    {
      worktreeId: 'w',
      tabId: '1',
      sessionId: 'a',
      title: 'Fix login',
      workspaceName: 'W',
      projectName: null
    },
    {
      worktreeId: 'w',
      tabId: '2',
      sessionId: 'b',
      title: 'Plan release',
      workspaceName: 'W',
      projectName: null
    }
  ]
}))

import { LayoutWindow } from './LayoutWindow'
import { LayoutButton } from './LayoutButton'
import { useChatLayoutsStore } from './chat-layouts-local'
import { currentSnapshot, useLayoutStore } from './layout-store'

const ref = (s: string) => ({ worktreeId: 'w', sessionId: s, tabId: s })

beforeEach(() => {
  toasts.length = 0
  mem.state.full = false
  mem.data.clear()
  useLayoutStore.getState().applySnapshot({ screens: [{ tabs: [], activeIndex: 0 }] })
  useChatLayoutsStore.setState({ layouts: [], status: 'idle', activeId: null })
})
afterEach(cleanup)

function open(showScreenCount = true) {
  const onOpenChange = vi.fn()
  render(<LayoutWindow open onOpenChange={onOpenChange} showScreenCount={showScreenCount} />)
  return onOpenChange
}

describe('Layout window', () => {
  it('says there are no layouts and offers Save as new layout', async () => {
    open()
    expect(await screen.findByText('No saved layouts yet.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Save as new layout' })).toBeTruthy()
  })

  it('saves the screen as a new named layout that becomes the one in use', async () => {
    useLayoutStore
      .getState()
      .applySnapshot({ screens: [{ tabs: [ref('a'), ref('b')], activeIndex: 1 }] })
    const onOpenChange = open()
    fireEvent.click(await screen.findByRole('button', { name: 'Save as new layout' }))
    const input = screen.getByLabelText('Name of the new layout') as HTMLInputElement
    expect(input.value).toBe('Layout 1')
    fireEvent.change(input, { target: { value: 'Planning' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(peek().map((l) => l.name)).toEqual(['Planning'])
    expect(useChatLayoutsStore.getState().activeId).toBe(peek()[0]!.id)
  })

  it('opens a layout at once and offers Go back, which restores exactly what was on screen', async () => {
    await useChatLayoutsStore.getState().create('Two', {
      screens: [{ tabs: [ref('a'), ref('b')], activeIndex: 0 }]
    })
    useChatLayoutsStore.getState().setActive(null)
    useLayoutStore.getState().applySnapshot({
      screens: [
        { tabs: [ref('b')], activeIndex: 0 },
        { tabs: [ref('a')], activeIndex: 0 }
      ]
    })
    const before = currentSnapshot()
    const onOpenChange = open()
    fireEvent.click(await screen.findByRole('button', { name: 'Open layout Two' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(currentSnapshot().screens).toHaveLength(1)
    const goBack = toasts.find((t) => t.action?.label === 'Go back')!
    goBack.action!.onClick()
    expect(currentSnapshot()).toEqual(before)
    expect(useChatLayoutsStore.getState().activeId).toBeNull()
  })

  it('shows Changed since saved only for the layout in use, and Override saves over it with an Undo', async () => {
    await useChatLayoutsStore
      .getState()
      .create('Desk', { screens: [{ tabs: [ref('a')], activeIndex: 0 }] })
    useLayoutStore.getState().applySnapshot({ screens: [{ tabs: [ref('a')], activeIndex: 0 }] })
    open()
    const row = (await screen.findByText('Desk')).closest('li')!
    expect(within(row).getByText('In use')).toBeTruthy()
    expect(within(row).queryByText('Changed since saved')).toBeNull()
    expect(
      (within(row).getByRole('button', { name: /^Override Desk/ }) as HTMLButtonElement).disabled
    ).toBe(true)
    useLayoutStore.getState().applySnapshot({ screens: [{ tabs: [ref('b')], activeIndex: 0 }] })
    await waitFor(() => expect(within(row).getByText('Changed since saved')).toBeTruthy())
    fireEvent.click(within(row).getByRole('button', { name: /^Override Desk/ }))
    await waitFor(() => expect(peek()[0]!.snapshot.screens[0]!.tabs[0]!.sessionId).toBe('b'))
    const undo = toasts.find((t) => t.action?.label === 'Undo')!
    undo.action!.onClick()
    await waitFor(() => expect(peek()[0]!.snapshot.screens[0]!.tabs[0]!.sessionId).toBe('a'))
  })

  it('lists the layout in use first, and Override on another layout takes it over, with an Undo that gives both back', async () => {
    await useChatLayoutsStore
      .getState()
      .create('First', { screens: [{ tabs: [ref('a')], activeIndex: 0 }] })
    await useChatLayoutsStore
      .getState()
      .create('Second', { screens: [{ tabs: [ref('b')], activeIndex: 0 }] })
    const secondId = useChatLayoutsStore.getState().activeId
    useLayoutStore
      .getState()
      .applySnapshot({ screens: [{ tabs: [ref('a'), ref('b')], activeIndex: 1 }] })
    open()
    await screen.findByText('Second')
    const names = () =>
      screen.getAllByRole('listitem').map((li) => li.getAttribute('data-layout-id'))
    expect(screen.getAllByRole('listitem')[0]!.textContent).toContain('Second')
    const first = screen.getByText('First').closest('li')!
    expect(
      (within(first).getByRole('button', { name: /^Override First/ }) as HTMLButtonElement).disabled
    ).toBe(false)
    expect(within(first).queryByText('Changed since saved')).toBeNull()
    fireEvent.click(within(first).getByRole('button', { name: /^Override First/ }))
    await waitFor(() =>
      expect(peek().find((l) => l.name === 'First')!.snapshot.screens[0]!.tabs).toHaveLength(2)
    )
    const firstId = peek().find((l) => l.name === 'First')!.id
    expect(useChatLayoutsStore.getState().activeId).toBe(firstId)
    toasts.find((t) => t.action?.label === 'Undo')!.action!.onClick()
    await waitFor(() =>
      expect(peek().find((l) => l.name === 'First')!.snapshot.screens[0]!.tabs).toHaveLength(1)
    )
    await waitFor(() => expect(useChatLayoutsStore.getState().activeId).toBe(secondId))
    expect(names()).toHaveLength(2)
  })

  it('renames, and asks before deleting without closing any chat', async () => {
    await useChatLayoutsStore
      .getState()
      .create('Old name', { screens: [{ tabs: [ref('a')], activeIndex: 0 }] })
    useLayoutStore.getState().applySnapshot({ screens: [{ tabs: [ref('a')], activeIndex: 0 }] })
    open()
    const row = (await screen.findByText('Old name')).closest('li')!
    fireEvent.click(within(row).getByRole('button', { name: 'Rename' }))
    const input = within(row).getByLabelText('Layout name')
    fireEvent.change(input, { target: { value: 'New name' } })
    fireEvent.click(within(row).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(peek()[0]!.name).toBe('New name'))
    const row2 = (await screen.findByText('New name')).closest('li')!
    fireEvent.click(within(row2).getByRole('button', { name: 'Delete' }))
    expect(peek()).toHaveLength(1)
    expect(within(row2).getByText(/no chat is closed/)).toBeTruthy()
    fireEvent.click(within(row2).getByRole('button', { name: 'Cancel' }))
    expect(peek()).toHaveLength(1)
    fireEvent.click(within(row2).getByRole('button', { name: 'Delete' }))
    fireEvent.click(row2.querySelector('[data-layout-delete-confirm]')!)
    await waitFor(() => expect(peek()).toHaveLength(0))
    expect(currentSnapshot().screens[0]!.tabs).toHaveLength(1)
  })

  it('says it was not saved when the server cannot be reached', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Save as new layout' }))
    mem.state.full = true
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Not saved')
    expect(peek()).toHaveLength(0)
  })

  it('shows the screen count only where asked, and changing it keeps the window open', async () => {
    const onOpenChange = open(true)
    await screen.findByText('No saved layouts yet.')
    fireEvent.click(screen.getByRole('button', { name: '3' }))
    expect(useLayoutStore.getState().count).toBe(3)
    expect(onOpenChange).not.toHaveBeenCalled()
    cleanup()
    open(false)
    await screen.findByText('No saved layouts yet.')
    expect(screen.queryByText('Number of screens')).toBeNull()
  })

  it('the button carries no layout names and opens the window', async () => {
    render(<LayoutButton compact />)
    const button = screen.getByRole('button', { name: 'Layout' })
    expect(button.textContent).toBe('')
    fireEvent.click(button)
    expect(await screen.findByRole('dialog')).toBeTruthy()
  })
})
