// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useChatVoiceStore } from '../chat-voice-store'

// "Show the call" text and the delete button (item 358): the texts say what is true, and the button says when a server did not delete.
const run = vi.hoisted(() => ({ result: { deleted: [] as string[], notDeleted: [] as string[] } }))
vi.mock('./chat-voice-delete-lines-run', () => ({
  deleteSavedCallText: vi.fn(async () => run.result)
}))

import { ChatVoiceShowCall } from './ChatVoiceShowCall'

beforeEach(() => {
  window.localStorage.clear()
  run.result = { deleted: [], notDeleted: [] }
  useChatVoiceStore.setState({ history: { 'local:a': [{ who: 'you', text: 'hello', at: 1 }] } })
})
afterEach(cleanup)

it('does not say the lines stay on this device or that Claude cannot see them', () => {
  const { container } = render(<ChatVoiceShowCall />)
  const text = container.textContent ?? ''
  expect(text).not.toMatch(/this device only/i)
  expect(text).not.toMatch(/does not see/i)
  expect(text).toMatch(/saved with this chat on your Orca server/)
  expect(text).toMatch(/Claude in this chat can read them/)
  expect(text).toMatch(/People you share the chat with do not see them on the page/)
})

it('says at the button that what Claude has already read stays in its conversation', () => {
  render(<ChatVoiceShowCall />)
  expect(
    screen.getByText(/What Claude has already read in this chat stays in its conversation/)
  ).toBeTruthy()
})

it('needs a second tap, then deletes through the server and shows no complaint when all went', async () => {
  run.result = { deleted: ['local:a'], notDeleted: [] }
  const { container } = render(<ChatVoiceShowCall />)
  const button = container.querySelector('[data-chat-voice-forget]') as HTMLElement
  fireEvent.click(button)
  expect(button.textContent).toBe('Tap again to delete')
  const { deleteSavedCallText } = await import('./chat-voice-delete-lines-run')
  expect(deleteSavedCallText).not.toHaveBeenCalled()
  fireEvent.click(button)
  await waitFor(() => expect(deleteSavedCallText).toHaveBeenCalledTimes(1))
  expect(container.querySelector('[data-chat-voice-forget-failed]')).toBeNull()
})

it('says so when a server did not delete a chat’s lines (a colleague’s device, an old server)', async () => {
  run.result = { deleted: [], notDeleted: ['local:a', 'env-1:b'] }
  const { container } = render(<ChatVoiceShowCall />)
  const button = container.querySelector('[data-chat-voice-forget]') as HTMLElement
  fireEvent.click(button)
  fireEvent.click(button)
  await waitFor(() =>
    expect(container.querySelector('[data-chat-voice-forget-failed]')?.textContent).toMatch(
      /Deleted on this device only\. 2 chat could not be deleted on its server\./
    )
  )
})
