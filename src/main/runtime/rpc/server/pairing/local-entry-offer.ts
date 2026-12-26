import {
  PAIRING_OFFER_VERSION,
  type PairingOffer
} from '../../../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import { encodePairingOffer } from '../../../../../shared/remote-runtime/pairing/pairing'
import type { DeviceRegistry } from './device-registry'

const OFFER_TTL_MS = 120_000

/** A signed-in owner's browser gets its own runtime device; the offer is the bare code the web client stores once. */
export function mintLocalEntryOffer(args: {
  registry: DeviceRegistry | null
  publicKeyB64: string | null
  hostDescriptor?: PairingOffer['hostDescriptor']
  endpoint: string
  name: string
}): { pairing: string; deviceId: string } | null {
  if (!args.registry || !args.publicKeyB64) {
    return null
  }
  try {
    const device = args.registry.addDevice(args.name, 'runtime', 'network', [], {
      offerTtlMs: OFFER_TTL_MS
    })
    const url = encodePairingOffer({
      v: PAIRING_OFFER_VERSION,
      endpoint: args.endpoint,
      deviceToken: device.token,
      publicKeyB64: args.publicKeyB64,
      pairedDeviceId: device.deviceId,
      scope: 'runtime',
      ...(args.hostDescriptor ? { hostDescriptor: args.hostDescriptor } : {})
    })
    return { pairing: new URL(url).searchParams.get('code') ?? '', deviceId: device.deviceId }
  } catch (error) {
    console.error('[runtime] Failed to mint a sign-in device:', error)
    return null
  }
}
