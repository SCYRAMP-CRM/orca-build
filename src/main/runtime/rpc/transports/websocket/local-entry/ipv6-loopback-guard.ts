import { createServer, type Server as NetServer, type Socket } from 'node:net'

// Why: a browser given "localhost" tries [::1] as well as 127.0.0.1. If this server holds only 127.0.0.1, any other
// program can listen on [::1]:<port> and show its own page (a false sign-in) under the very same address. Holding
// [::1] too, with the same listener, leaves nothing to take over.
export type Ipv6Guard = { close(): void; held: boolean }

export function guardIpv6Loopback(
  port: number,
  accept: (socket: Socket) => void,
  warn: (message: string) => void = console.warn
): Promise<Ipv6Guard> {
  return new Promise((resolve) => {
    const server: NetServer = createServer(accept)
    server.once('error', (error: NodeJS.ErrnoException) => {
      // No IPv6 here: nothing can listen there either. In use: another program has it, which the owner must hear about.
      if (error.code === 'EADDRINUSE') {
        warn(
          `[local-entry] another program is listening on [::1]:${port}; use http://127.0.0.1:${port}`
        )
      }
      resolve({ close: () => {}, held: false })
    })
    server.listen(port, '::1', () => {
      server.removeAllListeners('error')
      server.on('error', () => {})
      resolve({ close: () => server.close(), held: true })
    })
  })
}
