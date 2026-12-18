// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'
import {
  isChatRowSelection,
  resolveOneAtATime,
  resolvePhonePanel
} from './use-phone-layout-controller'

describe('which phone panel is open', () => {
  it('shows the chat list, the side panel or nothing', () => {
    expect(resolvePhonePanel(true, false)).toBe('list')
    expect(resolvePhonePanel(false, true)).toBe('right')
    expect(resolvePhonePanel(false, false)).toBeNull()
  })

  it('shows the list when both flags are open', () => {
    expect(resolvePhonePanel(true, true)).toBe('list')
  })
})

describe('one pane at a time', () => {
  const closed = { sidebarOpen: false, rightSidebarOpen: false }

  it('does nothing while at most one is open', () => {
    expect(resolveOneAtATime(closed, { sidebarOpen: true, rightSidebarOpen: false })).toBeNull()
    expect(resolveOneAtATime(closed, { sidebarOpen: false, rightSidebarOpen: true })).toBeNull()
  })

  it('keeps the side panel when it opens over the list', () => {
    expect(
      resolveOneAtATime(
        { sidebarOpen: true, rightSidebarOpen: false },
        { sidebarOpen: true, rightSidebarOpen: true }
      )
    ).toBe('close-list')
  })

  it('keeps the list when it opens over the side panel', () => {
    expect(
      resolveOneAtATime(
        { sidebarOpen: false, rightSidebarOpen: true },
        { sidebarOpen: true, rightSidebarOpen: true }
      )
    ).toBe('close-right')
  })
})

describe('choosing a chat in the list', () => {
  function list(html: string): { root: HTMLElement; query: (selector: string) => Element } {
    const root = document.createElement('div')
    root.innerHTML = html
    document.body.appendChild(root)
    return { root, query: (selector) => root.querySelector(selector)! }
  }

  it('closes the list for a tap on a chat row', () => {
    const { root, query } = list('<div data-worktree-id="w1"><span class="name">Chat</span></div>')
    expect(isChatRowSelection(query('.name'), root)).toBe(true)
  })

  it('closes the list for a tap on a row that is itself a button', () => {
    const { root, query } = list('<button data-worktree-id="w1"><span class="name">Chat</span></button>')
    expect(isChatRowSelection(query('.name'), root)).toBe(true)
  })

  it('keeps the list open for a row menu button', () => {
    const { root, query } = list(
      '<div data-worktree-id="w1"><button class="more" aria-haspopup="menu">...</button></div>'
    )
    expect(isChatRowSelection(query('.more'), root)).toBe(false)
  })

  it('ignores taps outside any row', () => {
    const { root, query } = list('<div class="search"><input /></div>')
    expect(isChatRowSelection(query('input'), root)).toBe(false)
  })
})
