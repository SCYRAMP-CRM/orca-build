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
    signIn: vi.fn(async () => 'ok' as const),
    signOut: vi.fn(async () => {}),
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

  it('keeps an edit at once, saves it with the Save button and says Saved', async () => {
    const client = fakeClient()
    render(<WebNotes client={client} onClose={() => {}} />)
    const text = await screen.findByDisplayValue('first')
    fireEvent.change(text, { target: { value: 'first, edited' } })
    expect(screen.getByText('Waiting to save')).toBeTruthy()
    expect(client.update).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Save$/ }))
    })
    await waitFor(() =>
      expect(client.update).toHaveBeenCalledWith('a', { title: 'Alpha', content: 'first, edited' })
    )
    expect(await screen.findByText('Saved')).toBeTruthy()
  })

  it('creates a note named for now at the top and opens it', async () => {
    const client = fakeClient()
    render(<WebNotes client={client} onClose={() => {}} />)
    await screen.findByDisplayValue('Alpha')
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: /New note/ })[0])
    })
    // the note is on screen at once, before the CRM has answered
    expect(screen.getByText('3 notes')).toBeTruthy()
    await waitFor(() =>
      expect(client.create).toHaveBeenCalledWith(
        'u1',
        expect.stringMatching(/^\d\d\/\d\d\/\d{4} \d\d:\d\d$/)
      )
    )
    await waitFor(() =>
      expect(document.querySelector('[data-note-id]')?.getAttribute('data-note-id')).toBe('new')
    )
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
    await waitFor(() => expect(client.remove).toHaveBeenCalledWith('a'))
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
    await waitFor(() =>
      expect(client.update).toHaveBeenCalledWith('a', { title: 'Alpha', content: 'changed' })
    )
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes at once and says so when the CRM refuses a change', async () => {
    const client = fakeClient({
      update: vi.fn(async () => {
        throw new NotesError('failed', 'no', 403)
      })
    })
    const onClose = vi.fn()
    render(<WebNotes client={client} onClose={onClose} />)
    fireEvent.change(await screen.findByDisplayValue('first'), { target: { value: 'changed' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Close notes' }))
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect((await screen.findByRole('alert')).textContent).toContain('Could not save')
  })

  it('with no connection the change waits and the screen says so', async () => {
    const client = fakeClient({
      update: vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      })
    })
    render(<WebNotes client={client} onClose={() => {}} />)
    fireEvent.change(await screen.findByDisplayValue('first'), { target: { value: 'changed' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Save$/ }))
    })
    await waitFor(() => expect(client.update).toHaveBeenCalled())
    expect(await screen.findByText('Waiting to save')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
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

  it('says notes are off when there is no client', async () => {
    render(<WebNotes client={null} onClose={() => {}} />)
    expect(await screen.findByText('Notes are not turned on for this computer.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})

describe('WebNotes under the one sign-in of Orca', () => {
  it('shows no form of its own when the sign-in has ended: the page goes to the one sign-in and remembers Notes was open', async () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    window.localStorage.setItem('orca-local-entry', '1')
    const client = fakeClient({
      load: vi.fn(async () => {
        throw new NotesError('signed-out', 'Sign in')
      })
    })
    render(<WebNotes client={client} onClose={() => {}} />)
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(screen.queryByLabelText('Password')).toBeNull()
    expect(client.signIn).not.toHaveBeenCalled()
    expect(JSON.parse(window.localStorage.getItem('orca-return-to') ?? '{}')).toMatchObject({
      notes: true
    })
    window.localStorage.clear()
    vi.unstubAllGlobals()
  })
})

describe('WebNotes sign-in on the Build web app', () => {
  it('shows a sign-in form when signed out, then loads the notes after a good sign-in', async () => {
    let signedIn = false
    const client = fakeClient({
      load: vi.fn(async () => {
        if (!signedIn) {
          throw new NotesError('signed-out', 'Sign in')
        }
        return { userId: 'u1', notes: [note('a', 'Alpha')] }
      }),
      signIn: vi.fn(async () => {
        signedIn = true
        return 'ok' as const
      })
    })
    render(<WebNotes client={client} onClose={() => {}} />)
    const name = await screen.findByLabelText('CRM user name or email')
    const password = screen.getByLabelText('Password') as HTMLInputElement
    expect(password.type).toBe('password')
    fireEvent.change(name, { target: { value: 'me@example.test' } })
    fireEvent.change(password, { target: { value: 'secret words' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    })
    expect(client.signIn).toHaveBeenCalledWith('me@example.test', 'secret words')
    expect(await screen.findByDisplayValue('Alpha')).toBeTruthy()
  })

  it('says why a sign-in failed, clears the password and keeps the form', async () => {
    const client = fakeClient({
      load: vi.fn(async () => {
        throw new NotesError('signed-out', 'Sign in')
      }),
      signIn: vi.fn(async () => 'wrong' as const)
    })
    render(<WebNotes client={client} onClose={() => {}} />)
    fireEvent.change(await screen.findByLabelText('CRM user name or email'), {
      target: { value: 'me' }
    })
    const password = screen.getByLabelText('Password') as HTMLInputElement
    fireEvent.change(password, { target: { value: 'nope' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    })
    expect(screen.getByRole('alert').textContent).toContain('Sign-in failed')
    expect(password.value).toBe('')
  })

  it('signs out from the header and returns to the form', async () => {
    let out = false
    const client = fakeClient({
      load: vi.fn(async () => {
        if (out) {
          throw new NotesError('signed-out', 'Sign in')
        }
        return { userId: 'u1', notes: [note('a', 'Alpha')] }
      }),
      signOut: vi.fn(async () => {
        out = true
      })
    })
    render(<WebNotes client={client} onClose={() => {}} />)
    await screen.findByDisplayValue('Alpha')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    })
    expect(client.signOut).toHaveBeenCalled()
    expect(await screen.findByLabelText('Password')).toBeTruthy()
  })

  it('says notes are off when the server has the relay switched off', async () => {
    const client = fakeClient({
      load: vi.fn(async () => {
        throw new NotesError('unavailable', 'off')
      })
    })
    render(<WebNotes client={client} onClose={() => {}} />)
    expect(await screen.findByText('Notes are not turned on for this computer.')).toBeTruthy()
  })
})

describe('WebNotes keeps a copy on this device', () => {
  it('opens again at once from the copy, without a spinner or a second CRM call', async () => {
    const client = fakeClient()
    const first = render(<WebNotes client={client} onClose={() => {}} />)
    await screen.findByDisplayValue('Alpha')
    first.unmount()
    render(<WebNotes client={client} onClose={() => {}} />)
    expect(screen.queryByText('Loading notes…')).toBeNull()
    expect(screen.getByDisplayValue('Alpha')).toBeTruthy()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    expect(client.load).toHaveBeenCalledTimes(1)
  })

  it('the Refresh button checks the CRM at once and shows what changed', async () => {
    const client = fakeClient()
    render(<WebNotes client={client} onClose={() => {}} />)
    await screen.findByDisplayValue('Alpha')
    client.load.mockResolvedValueOnce({
      userId: 'u1',
      notes: [note('a', 'Alpha', 'first'), note('b', 'Beta'), note('c', 'Gamma')]
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Refresh notes' }))
    })
    expect(client.load).toHaveBeenCalledTimes(2)
    expect(screen.getByText('3 notes')).toBeTruthy()
  })

  it('a check that returns while typing does not replace the text being typed', async () => {
    const client = fakeClient()
    render(<WebNotes client={client} onClose={() => {}} />)
    const text = await screen.findByDisplayValue('first')
    fireEvent.change(text, { target: { value: 'first, and more typed' } })
    client.load.mockResolvedValueOnce({
      userId: 'u1',
      notes: [note('a', 'Alpha', 'changed in the CRM'), note('b', 'Beta')].map((n) => ({
        ...n,
        updatedAt: '2026-12-19T00:00:00Z'
      }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Refresh notes' }))
    })
    expect((screen.getByLabelText('Note text') as HTMLTextAreaElement).value).toBe(
      'first, and more typed'
    )
  })

  it('a check shows a changed note in the editor when nothing was typed', async () => {
    const client = fakeClient()
    render(<WebNotes client={client} onClose={() => {}} />)
    await screen.findByDisplayValue('first')
    client.load.mockResolvedValueOnce({
      userId: 'u1',
      notes: [{ ...note('a', 'Alpha', 'changed in the CRM'), updatedAt: '2026-12-19T00:00:00Z' }]
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Refresh notes' }))
    })
    expect((screen.getByLabelText('Note text') as HTMLTextAreaElement).value).toBe(
      'changed in the CRM'
    )
  })
})

describe('WebNotes with more notes than one page', () => {
  it('says plainly there are more, and Show more loads the next page', async () => {
    const pageOf = (n: number): CrmNote[] =>
      Array.from({ length: n }, (_, i) => note(`n${i}`, `Note ${i}`))
    const client = fakeClient({
      load: vi.fn(async (options?: { pages?: number; fromPage?: number }) => ({
        userId: 'u1',
        total: 230,
        notes: pageOf(230).slice(
          ((options?.fromPage ?? 1) - 1) * 100,
          ((options?.fromPage ?? 1) - 1 + (options?.pages ?? 1)) * 100
        )
      }))
    })
    render(<WebNotes client={client} onClose={() => {}} />)
    expect(await screen.findByText('Showing 100 of 230 notes')).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    })
    expect(await screen.findByText('Showing 200 of 230 notes')).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    })
    expect(await screen.findByText('230 notes')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })
})
