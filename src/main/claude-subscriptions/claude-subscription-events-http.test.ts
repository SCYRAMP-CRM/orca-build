import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import type { ClaudeSubscriptionCredential } from './claude-subscription-broker-client'
import {
  ClaudeSubscriptionEvents,
  type ClaudeSubscriptionEvent
} from './claude-subscription-events'
import { ClaudeSubscriptionPasses } from './claude-subscription-pass'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('the service’s event stream over a real connection', () => {
  const open: ServerResponse[] = []
  const servers: ReturnType<typeof createServer>[] = []
  afterEach(() => {
    for (const response of open.splice(0)) {
      response.destroy()
    }
    for (const server of servers.splice(0)) {
      server.close()
    }
  })

  it('connects again after the service drops the connection, and gets messages on the new one', async () => {
    let connections = 0
    const server = createServer((request, response) => {
      if (!request.url?.startsWith('/v1/org/claude-pool/events')) {
        response.writeHead(404).end()
        return
      }
      connections += 1
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.write('event: hello\ndata: {"ok":true}\n\n')
      open.push(response)
    })
    servers.push(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    const credential: ClaudeSubscriptionCredential = {
      id: 'sign-in-1',
      cookie: 'crm_token=MADEUP',
      crmUrl: 'http://127.0.0.1:1',
      serviceUrl: url,
      displayName: 'Person'
    }
    const passes = new ClaudeSubscriptionPasses({
      fetch: (async () =>
        new Response(
          JSON.stringify({ pass: 'made-up-pass-0000000000000000', expiresIn: 86400 })
        )) as typeof fetch,
      now: Date.now
    })
    const events: ClaudeSubscriptionEvent[] = []
    const connection = new ClaudeSubscriptionEvents({
      fetch: (input, init) => fetch(input, init),
      credential: () => credential,
      passes,
      onEvent: (event) => events.push(event),
      random: () => 0
    })
    connection.keepOpen()
    await sleep(300)
    expect(connections).toBe(1)
    // The service cuts the connection (a reset, not an end event).
    open.shift()!.destroy()
    await sleep(1_500)
    expect(connections).toBe(2)
    open[0]!.write(
      'event: switch\ndata: {"type":"switch","leaseId":"l1","reason":"off","stopNow":true}\n\n'
    )
    await sleep(200)
    connection.close()
    expect(events).toEqual([{ type: 'switch', leaseId: 'l1', reason: 'off', stopNow: true }])
  }, 10_000)
})
