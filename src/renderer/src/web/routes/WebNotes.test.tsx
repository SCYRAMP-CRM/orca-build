// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WebNotes } from './WebNotes'
import { NotesError, type CrmNote, type NotesClient } from './web-notes-client'

const note = (id: string, title: string, content = ''): CrmNote => ({
  id,
  title,
  content,
  createdAt: '2026-12-18T10:00:00Z',
  updatedAt: '2026-12-18T10:30:00Z'
})

function fakeClient(
  over: Partial<NotesClient> = {}
): NotesClient & { [K in keyof NotesClient]: ReturnType<typeof vi.fn> } {
  return {
    load: vi.fn(async () => ({
      userId: 'u1',
      notes: [note('a', 'Alpha', 'first'), note('b', 'Beta')]
    })),
    create: vi.fn(async (_user: string, title: string) => note('new', title)),
    update: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    reorder: vi.fn(async () => {}),
    ...over
  } as never
}

afterEach(cleanup)

describe('WebNotes', () => {
  it('shows the notebook: list, first note open, count', async () => {
    render(<WebNotes client={fakeClient()} onClose={() => {}} />)
    expect(await screen.findByDisplayValue('Alpha')).toBeTruthy()
    expect(screen.getByDisplayValue('first')).toBeTruthy()
    expect(screen.getByText('2 notes')).toBeTruthy()
    expect(screen.getByRole('dialog', { name: 'Notes' }).className).toContain('fixed inset-0')
  })

  it('saves an edit with the Save button and marks it saved', async () => {
    const client = fakeClient()
    render(<WebNotes client={client} onClose={() => {}} />)
    const text = await screen.findByDisplayValue('first')
    fireEvent.change(text, { target: { value: 'first, edited' } })
    expect(screen.getByText('Unsaved')).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Save$/ }))
    })
    expect(client.update).toHaveBeenCalledWith('a', { title: 'Alpha', content: 'first, edited' })
    expect(screen.getByText('Saved')).toBeTruthy()
  })

  it('creates a note named for now at the top and opens it', async () => {
    const client = fakeClient()
    render(<WebNotes client={client} onClose={() => {}} />)
    await screen.findByDisplayValue('Alpha')
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: /New note/ })[0])
    })
    expect(client.create).toHaveBeenCalledWith(
      'u1',
      expect.stringMatching(/^\d\d\/\d\d\/\d{4} \d\d:\d\d$/)
    )
    expect(screen.getByText('3 notes')).toBeTruthy()
    expect(document.querySelector('[data-note-id]')?.getAttribute('data-note-id')).toBe('new')
  })

  it('deletes only after the second tap, then opens the next note', async () => {
    const client = fakeClient()
    render(<WebNotes client={client} onClose={() => {}} />)
    await screen.findByDisplayValue('Alpha')
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }))
    expect(client.remove).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete this note' }))
    })
    expect(client.remove).toHaveBeenCalledWith('a')
    expect(screen.getByDisplayValue('Beta')).toBeTruthy()
    expect(screen.getByText('1 note')).toBeTruthy()
  })

  it('Keep cancels a delete', async () => {
    const client = fakeClient()
    render(<WebNotes client={client} onClose={() => {}} />)
    await screen.findByDisplayValue('Alpha')
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
    expect(screen.queryByRole('button', { name: 'Delete this note' })).toBeNull()
    expect(client.remove).not.toHaveBeenCalled()
  })

  it('filters the list by search and switches reordering off', async () => {
    render(<WebNotes client={fakeClient()} onClose={() => {}} />)
    await screen.findByDisplayValue('Alpha')
    fireEvent.change(screen.getByLabelText('Search notes…'), { target: { value: 'bet' } })
    expect(document.querySelectorAll('[data-note-id]')).toHaveLength(1)
    expect(screen.getByText(/Clear the search to drag notes/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search notes…'), { target: { value: 'zzz' } })
    expect(screen.getByText('Nothing matches that search.')).toBeTruthy()
  })

  it('Escape saves an unsaved note, then closes', async () => {
    const client = fakeClient()
    const onClose = vi.fn()
    render(<WebNotes client={client} onClose={onClose} />)
    fireEvent.change(await screen.findByDisplayValue('first'), { target: { value: 'changed' } })
    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' })
    })
    expect(client.update).toHaveBeenCalledWith('a', { title: 'Alpha', content: 'changed' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('stays open and says so when the save fails', async () => {
    const client = fakeClient({
      update: vi.fn(async () => {
        throw new Error('x')
      })
    })
    const onClose = vi.fn()
    render(<WebNotes client={client} onClose={onClose} />)
    fireEvent.change(await screen.findByDisplayValue('first'), { target: { value: 'changed' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Close notes' }))
    })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('could not be saved')
  })

  it('Alt+N inside the notes closes them; Escape in an inner menu does not', async () => {
    const onClose = vi.fn()
    render(<WebNotes client={fakeClient()} onClose={onClose} />)
    await screen.findByDisplayValue('Alpha')
    const menu = document.createElement('div')
    menu.setAttribute('role', 'menu')
    screen.getByRole('dialog', { name: 'Notes' }).appendChild(menu)
    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' })
    })
    expect(onClose).not.toHaveBeenCalled()
    menu.remove()
    await act(async () => {
      fireEvent.keyDown(window, { key: 'n', code: 'KeyN', altKey: true })
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('asks for the CRM sign-in, offers Try again, and reloads', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new NotesError('signed-out', 'x'))
      .mockResolvedValue({ userId: 'u1', notes: [note('a', 'Alpha')] })
    render(<WebNotes client={fakeClient({ load })} onClose={() => {}} />)
    expect(await screen.findByText('Sign in to the CRM to see your notes.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open the CRM sign-in' }).getAttribute('href')).toBe(
      '/?page=crm'
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    })
    await waitFor(() => expect(screen.getByDisplayValue('Alpha')).toBeTruthy())
  })

  it('says notes need the Dev CRM sign-in when there is no CRM front', async () => {
    render(<WebNotes client={null} onClose={() => {}} />)
    expect(await screen.findByText(/need the CRM sign-in of Orca Dev/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})
