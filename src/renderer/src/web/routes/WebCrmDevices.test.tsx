// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DevicesError, type CrmDevice, type DevicesByUser } from './web-devices-client'
import { WebCrmDevices } from './WebCrmDevices'

const device = (id: string, name: string, over: Partial<CrmDevice> = {}): CrmDevice => ({
  id,
  deviceId: `${id}-device`,
  name,
  platform: 'win32',
  addedAt: '2026-12-18T10:00:00.000Z',
  chatCount: 2,
  mine: false,
  ...over
})

const everyone: DevicesByUser = {
  scope: 'all',
  users: [
    {
      userId: 'u1',
      name: 'Person A',
      email: 'a@x.test',
      devices: [
        device('d1', 'Home PC', { mine: true }),
        device('d2', 'Laptop', { platform: 'darwin', mine: true })
      ]
    },
    { userId: 'u2', name: 'Person B', email: 'b@x.test', devices: [device('d3', 'B workstation')] }
  ]
}

function fakeClient(data: DevicesByUser = everyone) {
  return {
    list: vi.fn(),
    register: vi.fn(),
    listByUser: vi.fn(async () => data),
    rename: vi.fn(async (id: string, name: string) => device(id, name)),
    remove: vi.fn(async () => {})
  }
}

afterEach(cleanup)

describe('WebCrmDevices', () => {
  it('lists devices grouped by person, with platform, date and chat count', async () => {
    render(<WebCrmDevices client={fakeClient()} />)
    expect(await screen.findByText('Person A')).toBeTruthy()
    const groups = document.querySelectorAll('[data-device-group]')
    expect(groups).toHaveLength(2)
    expect(within(groups[0] as HTMLElement).getByText('Home PC')).toBeTruthy()
    expect(within(groups[0] as HTMLElement).getByText('2 devices')).toBeTruthy()
    expect(within(groups[0] as HTMLElement).getByText('You')).toBeTruthy()
    expect(within(groups[1] as HTMLElement).getByText('b@x.test')).toBeTruthy()
    expect(screen.getByText(/macOS/)).toBeTruthy()
    // Nothing says online or offline, and nothing shows a last-seen time.
    expect(document.body.textContent?.toLowerCase()).not.toMatch(/online|offline|last seen/)
  })

  it('reads once when it opens and once after a rename', async () => {
    const client = fakeClient()
    render(<WebCrmDevices client={client} />)
    await screen.findByText('Person A')
    expect(client.listByUser).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Rename Home PC' }))
    fireEvent.change(screen.getByLabelText('Device name'), { target: { value: 'Study PC' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    })
    expect(client.rename).toHaveBeenCalledWith('d1', 'Study PC')
    await waitFor(() => expect(client.listByUser).toHaveBeenCalledTimes(2))
  })

  it('removes only after a confirmation, then reads the list again', async () => {
    const client = fakeClient()
    render(<WebCrmDevices client={client} />)
    await screen.findByText('Person A')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Laptop' }))
    expect(client.remove).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    })
    expect(client.remove).toHaveBeenCalledWith('d2')
    await waitFor(() => expect(client.listByUser).toHaveBeenCalledTimes(2))
  })

  it('shows change buttons only on a person’s own devices, and on every row for an admin', async () => {
    const own: DevicesByUser = {
      scope: 'own',
      users: [
        {
          userId: 'u1',
          name: 'Person A',
          email: null,
          devices: [device('d1', 'Home PC', { mine: true })]
        }
      ]
    }
    const first = render(<WebCrmDevices client={fakeClient(own)} />)
    await screen.findByText('Home PC')
    expect(screen.getByRole('button', { name: 'Rename Home PC' })).toBeTruthy()
    first.unmount()
    const foreign: DevicesByUser = {
      scope: 'own',
      users: [{ userId: 'u9', name: 'Somebody', email: null, devices: [device('d9', 'Their PC')] }]
    }
    render(<WebCrmDevices client={fakeClient(foreign)} />)
    await screen.findByText('Their PC')
    expect(screen.queryByRole('button', { name: 'Rename Their PC' })).toBeNull()
    cleanup()
    render(<WebCrmDevices client={fakeClient(everyone)} />)
    await screen.findByText('B workstation')
    expect(screen.getByRole('button', { name: 'Rename B workstation' })).toBeTruthy()
  })

  it('says so when the CRM does not have devices yet, with a way to try again', async () => {
    const client = fakeClient()
    client.listByUser.mockRejectedValueOnce(new DevicesError('unavailable', 'x'))
    render(<WebCrmDevices client={client} />)
    expect((await screen.findByRole('alert')).textContent).toContain('not switched on yet')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    })
    expect(await screen.findByText('Person A')).toBeTruthy()
  })

  it('shows an empty state with how a device gets added', async () => {
    render(<WebCrmDevices client={fakeClient({ scope: 'own', users: [] })} />)
    expect(await screen.findByText('You have not added a device yet.')).toBeTruthy()
    expect(screen.getByText(/Add this device/)).toBeTruthy()
  })

  it('a failed change shows a message and reads the list again', async () => {
    const client = fakeClient()
    client.remove.mockRejectedValueOnce(new DevicesError('failed', 'x'))
    render(<WebCrmDevices client={client} />)
    await screen.findByText('Person A')
    fireEvent.click(screen.getByRole('button', { name: 'Remove Home PC' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    })
    expect((await screen.findByRole('alert')).textContent).toContain('did not go through')
    expect(client.listByUser).toHaveBeenCalledTimes(2)
  })
})
