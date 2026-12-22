// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WebRouteShell } from './WebRouteShell'

describe('WebRouteShell Alt+N opens the CRM notes', () => {
  // Why: the Build button polls the server; a pending fetch keeps it idle here.
  vi.stubGlobal('fetch', () => new Promise(() => {}))
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  const altN = (): void => {
    fireEvent.keyDown(window, { key: 'n', code: 'KeyN', altKey: true })
  }

  it('opens the notes over the whole page on Alt+N, not the CRM tools page, and closes on Alt+N, Esc or Close', async () => {
    window.history.replaceState(null, '', '/orca')
    render(<WebRouteShell orca={<div>orca workspace</div>} />)
    expect(screen.queryByRole('dialog')).toBeNull()

    act(() => altN())
    const dialog = await screen.findByRole('dialog', { name: 'Notes' })
    expect(dialog.className).toContain('fixed inset-0')
    expect(document.querySelector('[data-crm-overlay]')).toBeNull()
    expect(screen.queryByRole('button', { name: /Back to Orca/ })).toBeNull()
    expect(screen.getByText('orca workspace')).toBeTruthy()

    await act(async () => altN())
    expect(screen.queryByRole('dialog')).toBeNull()

    act(() => altN())
    await screen.findByRole('dialog', { name: 'Notes' })
    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' })
    })
    expect(screen.queryByRole('dialog')).toBeNull()

    act(() => altN())
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Close notes' }))
    })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens the same notes from Search pages, for touch', async () => {
    window.history.replaceState(null, '', '/orca')
    render(<WebRouteShell orca={<div>orca workspace</div>} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Search pages/ }))
    })
    const option = await screen.findByRole('option', { name: /Notes/ })
    expect(option.textContent).toContain('Alt+N')
    await act(async () => {
      fireEvent.click(option)
    })
    expect(await screen.findByRole('dialog', { name: 'Notes' })).toBeTruthy()
  })
})
