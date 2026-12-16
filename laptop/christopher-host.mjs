// Christopher mode's process. The standard Orca server starts it and owns its lifetime through IPC.
import { startChristopherGateway } from './christopher-gateway.mjs'
import { createChristopherRuntime } from './christopher-runtime.mjs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const launcherRoot = dirname(fileURLToPath(import.meta.url))
let runtime
let gateway
let stopping = false

async function stop() {
  if (stopping) {
    return
  }
  stopping = true
  gateway?.close()
  try {
    await runtime?.close()
    process.exit(0)
  } catch {
    process.stderr.write('Christopher mode did not shut down cleanly.\n')
    process.exit(1)
  }
}

async function start({ port, standardPort, profileBase, updatePort, updateToken }) {
  runtime = createChristopherRuntime({
    launcherRoot,
    profileBase,
    updateBroker: { port: updatePort, token: updateToken }
  })
  gateway = await startChristopherGateway({
    port,
    runtime,
    standardUrl: 'http://127.0.0.1:' + standardPort + '/orca'
  })
  process.send({ type: 'ready', port: gateway.port })
}

process.once('message', (message) => {
  void start(message).catch((error) => {
    const busy = error?.code === 'EADDRINUSE'
    process.send(
      {
        type: 'failed',
        message: busy
          ? 'Christopher mode could not start because port ' + message.port + ' is in use.'
          : 'Christopher mode could not start.'
      },
      () => void stop()
    )
  })
})
process.on('disconnect', () => void stop())
// Why ignored: Ctrl+C reaches every console process; the server that owns this one ends it in order.
process.on('SIGINT', () => {})
process.on('SIGTERM', () => void stop())
