// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AccountsList } from './AccountsList'
import { readAccountsList } from './accounts-page-client'

vi.mock('./accounts-page-client', () => ({ readAccountsList: vi.fn() }))

const row = (id: string, address: string, disabled: boolean) => ({
  id,
  address,
  note: null,
  noteHidden: false,
  recoveryEmail: null,
  phone: null,
  usedFor: [],
  hasPassword: false,
  authenticator: null,
  disabled,
  updatedAt: null
})

afterEach(cleanup)

describe('accounts list', () => {
  it('opens on the active rows and filters by state and search', async () => {
    vi.mocked(readAccountsList).mockResolvedValue({
      connected: true,
      rows: [row('1', 'first@example.test', false), row('2', 'second@example.test', true)]
    })
    render(<AccountsList tab="email" />)
    expect(await screen.findByText('first@example.test')).toBeTruthy()
    expect(screen.queryByText('second@example.test')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    expect(screen.getByText('second@example.test')).toBeTruthy()

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'second' } })
    expect(screen.queryByText('first@example.test')).toBeNull()
  })

  it('says in words why there is no list', async () => {
    vi.mocked(readAccountsList).mockResolvedValue({ connected: false, problem: 'not-set-up' })
    render(<AccountsList tab="email" />)
    expect((await screen.findByRole('alert')).textContent).toContain('not connected')
  })
})
