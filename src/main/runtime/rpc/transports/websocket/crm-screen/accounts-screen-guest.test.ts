// Where a guest's sign-in comes from: the address of the connection, or, when it comes through this computer's own connector
// (loopback), the one address that connector put in the forwarding header. From anywhere else the header is not believed.
import type { IncomingMessage } from 'node:http'
import { describe, expect, it } from 'vitest'
import { guestSource } from './accounts-screen-guest'

const request = (address: string | undefined, forwarded?: string | string[]): IncomingMessage =>
  ({
    socket: { remoteAddress: address },
    headers: forwarded === undefined ? {} : { 'x-forwarded-for': forwarded }
  }) as unknown as IncomingMessage

describe('guestSource', () => {
  it('is the connection address when nothing is forwarded', () => {
    expect(guestSource(request('100.64.0.7'))).toBe('100.64.0.7')
    expect(guestSource(request('::ffff:100.64.0.7'))).toBe('100.64.0.7')
    expect(guestSource(request('127.0.0.1'))).toBe('127.0.0.1')
    expect(guestSource(request(undefined))).toBe('unknown')
  })

  it("believes the forwarding header only from this computer's own connector", () => {
    expect(guestSource(request('127.0.0.1', '100.64.0.8'))).toBe('100.64.0.8')
    expect(guestSource(request('::1', '100.64.0.8'))).toBe('100.64.0.8')
    expect(guestSource(request('::ffff:127.0.0.1', '100.64.0.8'))).toBe('100.64.0.8')
    expect(guestSource(request('100.64.0.7', '100.64.0.8'))).toBe('100.64.0.7')
    expect(guestSource(request('203.0.113.9', '100.64.0.8'))).toBe('203.0.113.9')
  })

  it('takes the last address of the header (the one the connector wrote) and ignores anything that is not an address', () => {
    expect(guestSource(request('127.0.0.1', '6.6.6.6, 100.64.0.8'))).toBe('100.64.0.8')
    expect(guestSource(request('127.0.0.1', 'not-an-address'))).toBe('127.0.0.1')
    expect(guestSource(request('127.0.0.1', ['1.1.1.1', '100.64.0.9']))).toBe('127.0.0.1')
    expect(guestSource(request('127.0.0.1', 'fd7a:115c:a1e0::1'))).toBe('fd7a:115c:a1e0::1')
  })
})
