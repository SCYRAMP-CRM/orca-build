import { createServer as createHttp, request } from 'node:http'
import { createServer as createNet, type AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
import { guardIpv6Loopback } from './ipv6-loopback-guard'

async function freePort(): Promise<number> {
  const probe = createNet()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const { port } = probe.address() as AddressInfo
  await new Promise<void>((resolve) => probe.close(() => resolve()))
  return port
}

const get = (port: number): Promise<number> =>
  new Promise((resolve, reject) => {
    request({ host: '::1', port, path: '/' }, (res) => resolve(res.statusCode ?? 0))
      .on('error', reject)
      .end()
  })

describe('[::1] guard', () => {
  it('answers on [::1] with the same listener, and refuses to share the port with another program', async () => {
    const port = await freePort()
    const http = createHttp((_req, res) => res.writeHead(204).end())
    await new Promise<void>((resolve) => http.listen(port, '127.0.0.1', resolve))
    const warnings: string[] = []
    const guard = await guardIpv6Loopback(
      port,
      (socket) => http.emit('connection', socket),
      (m) => warnings.push(m)
    )
    if (!guard.held) {
      // This computer has no IPv6 loopback: nothing else can listen there either.
      http.close()
      return
    }
    expect(await get(port)).toBe(204)
    const second = await guardIpv6Loopback(
      port,
      () => {},
      (m) => warnings.push(m)
    )
    expect(second.held).toBe(false)
    expect(warnings.some((m) => m.includes(`[::1]:${port}`))).toBe(true)
    guard.close()
    http.close()
  })
})
