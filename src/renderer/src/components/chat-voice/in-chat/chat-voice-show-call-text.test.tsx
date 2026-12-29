// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useChatVoiceStore } from '../chat-voice-store'
import { useClearedLinesStore } from './chat-voice-cleared-store'

// "Show the call" text and the delete button (item 358): the texts say what is true, and the button says when a server did not delete.
const run = vi.hoisted(() => ({ result: { deleted: [] as string[], notDeleted: [] as string[] } }))
vi.mock('./chat-voice-delete-lines-run', () => ({
  deleteSavedCallText: vi.fn(async () => run.result)
}))

import { ChatVoiceShowCall } from './ChatVoiceShowCall'

beforeEach(() => {
  window.localStorage.clear()
  run.result = { deleted: [], notDeleted: [] }
  useClearedLinesStore.setState({ at: {}, held: {} })
  useChatVoiceStore.setState({ history: { 'local:a': [{ who: 'you', text: 'hello', at: 1 }] } })
})
afterEach(cleanup)

it('does not say the lines stay on this device or that Claude cannot see them', () => {
  const { container } = render(<ChatVoiceShowCall />)
  const text = container.textContent ?? ''
  expect(text).not.toMatch(/this device only/i)
  expect(text).not.toMatch(/does not see/i)
  expect(text).toMatch(/saved with this chat on your Bhole AI server/)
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
      /Deleted on this device\. The saved copy of 2 chat could not be deleted on its server: it stays there and is still shown\./
    )
  )
})

it('says before the delete what really happens: which chats, a server that cannot delete, and copies in another device’s browser', () => {
  const { container } = render(<ChatVoiceShowCall />)
  const note = container.querySelector('[data-chat-voice-forget-note]')?.textContent ?? ''
  expect(note).toMatch(/whichever device made the call/)
  expect(note).toMatch(
    /If a server cannot delete it, the saved copy stays there and is still shown/
  )
  expect(note).toMatch(/Copies kept only in another device’s browser are deleted on that device/)
  expect(note).not.toMatch(/this device only/i)
})

it('offers the delete when only the server holds lines (the call was made on another device)', () => {
  useChatVoiceStore.setState({ history: {} })
  const none = render(<ChatVoiceShowCall />)
  expect(none.container.querySelector('[data-chat-voice-forget]')).toBeNull()
  none.unmount()
  useClearedLinesStore.getState().hold('local:b')
  const shown = render(<ChatVoiceShowCall />)
  expect(shown.container.querySelector('[data-chat-voice-forget]')).not.toBeNull()
})
