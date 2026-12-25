import type { ChatNamesStatus } from '../../../../shared/chat-names/chat-names-contract'
import type { CrmDevice } from './web-devices-client'

/** What "Add this device" should offer, from what Orca on this computer says and what the CRM lists. */
export type AddDevicePlan =
  | { kind: 'none' }
  /** Signed in, this computer already sends its chat names: put it on the person's device list. */
  | { kind: 'register'; deviceId: string; name: string }
  /** Signed in, this computer is not linked to the CRM yet: link it (one-time code made here), then list it. */
  | { kind: 'connect'; name: string }

/**
 * `devices` is null when the CRM list could not be read (signed out, route not there yet): then a signed-in
 * page offers nothing, because nothing it did could be saved.
 */
export function planAddDevice(input: {
  signedIn: boolean
  status: ChatNamesStatus
  devices: CrmDevice[] | null
}): AddDevicePlan {
  const { signedIn, status, devices } = input
  const name = status.thisComputerName
  // Without a CRM sign-in in this browser the list cannot be written; Devices has the sign-in.
  if (!signedIn || !devices) {
    return { kind: 'none' }
  }
  const deviceId = status.thisDeviceId
  if (!deviceId) {
    return { kind: 'connect', name }
  }
  return devices.some((device) => device.deviceId === deviceId)
    ? { kind: 'none' }
    : { kind: 'register', deviceId, name }
}
