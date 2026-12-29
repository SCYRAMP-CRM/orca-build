// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatNamesStatus } from '../../../../../shared/chat-names/chat-names-contract'

const calls = vi.hoisted(() => ({ signIn: vi.fn(), disconnect: vi.fn(), read: vi.fn() }))
vi.mock('@/web/routes/web-chat-names-client', () => ({
  signInToCrm: calls.signIn,
  disconnectChatNames: calls.disconnect,
  readChatNames: calls.read
}))

import { CrmConnection } from './CrmConnection'
import { applyChatNamesStatus, resetChatNamesStoreForTest } from './chat-names-store'

const status = (over: Partial<ChatNamesStatus> = {}): ChatNamesStatus => ({
  connected: false,
  thisDeviceId: null,
  thisComputerName: 'Home PC',
  lastSentAt: null,
  problem: null,
  computers: [],
  chats: [],
  addresses: {},
  signIn: { name: null },
  ...over
})
const open = async (shown: ChatNamesStatus, button: string): Promise<void> => {
  calls.read.mockResolvedValue(shown)
  applyChatNamesStatus(shown)
  render(<CrmConnection />)
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: button }))
  })
}

beforeEach(() => {
  calls.signIn.mockReset()
  calls.disconnect.mockReset()
  resetChatNamesStoreForTest()
})
afterEach(cleanup)

describe('the CRM connection under the other devices', () => {
  it('signs in with what was typed, then shows who is signed in and keeps no password', async () => {
    const connected = status({ connected: true, signIn: { name: 'Asha Example' } })
    calls.signIn.mockResolvedValue({ failure: null, status: connected })
    await open(status(), 'Sign in to CRM')
    fireEvent.change(screen.getByLabelText('CRM username or email'), {
      target: { value: ' asha ' }
    })
    fireEvent.change(screen.getByLabelText('CRM password'), { target: { value: 'made-up' } })
    calls.read.mockResolvedValue(connected)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    })

    expect(calls.signIn).toHaveBeenCalledWith('asha', 'made-up')
    expect(screen.getByText(/Signed in as Asha Example/)).toBeTruthy()
    expect(screen.queryByLabelText('CRM password')).toBeNull()
  })

  it('a refused sign-in keeps the form, empties the password and says why', async () => {
    calls.signIn.mockResolvedValue({ failure: 'wrong', status: status() })
    await open(status(), 'Sign in to CRM')
    fireEvent.change(screen.getByLabelText('CRM username or email'), { target: { value: 'asha' } })
    fireEvent.change(screen.getByLabelText('CRM password'), { target: { value: 'nope' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    })

    expect(screen.getByRole('alert').textContent).toContain('Sign-in failed')
    expect((screen.getByLabelText('CRM password') as HTMLInputElement).value).toBe('')
  })

  it('signs out, and says so when the CRM could not be reached', async () => {
    const connected = status({ connected: true, signIn: { name: 'Asha Example' } })
    calls.disconnect.mockResolvedValue({ ...connected, problem: 'offline' })
    await open(connected, 'CRM: Asha Example')
    calls.read.mockResolvedValue({ ...connected, problem: 'offline' })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    })

    expect(calls.disconnect).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/Still connected/)).toBeTruthy()
  })

  it('a code connection keeps its disconnect and can also sign in, without unlinking', async () => {
    await open(status({ connected: true }), 'CRM connection')

    expect(screen.getByText(/This computer is connected/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Disconnect this computer' })).toBeTruthy()
    expect(screen.getByText(/Signing in to the same account keeps this connection/)).toBeTruthy()
    expect(screen.getByLabelText('CRM password')).toBeTruthy()
    expect(calls.disconnect).not.toHaveBeenCalled()
  })

  it('a code connection on an older server only disconnects', async () => {
    await open(status({ connected: true, signIn: undefined }), 'CRM connection')

    expect(screen.getByRole('button', { name: 'Disconnect this computer' })).toBeTruthy()
    expect(screen.queryByLabelText('CRM password')).toBeNull()
    expect(screen.queryByText(/after the next Bhole AI release/)).toBeNull()
  })

  it('an older server offers no form and says when signing in will work', async () => {
    await open(status({ signIn: undefined }), 'Sign in to CRM')

    expect(screen.getByText(/works here after the next Bhole AI release/)).toBeTruthy()
    expect(screen.queryByLabelText('CRM password')).toBeNull()
  })
})
