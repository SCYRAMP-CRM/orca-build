import { execFile, spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readFile, realpath, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'

const loopback = '127.0.0.1'
const permissionError = () => new Error('The Christopher session is unavailable.')
const exec = promisify(execFile)

export function createChristopherRuntime({ launcherRoot, profileBase, updateBroker }) {
  const serverRoot = join(launcherRoot, 'out', 'orcad')
  const webRoot = join(launcherRoot, 'out', 'web')
  const profiles = join(profileBase, 'profiles')
  let active
  let closed = false
  let sessionCurrent
  let frontPort
  let sequence = Promise.resolve()

  function sequential(operation) {
    const pending = sequence.then(operation)
    sequence = pending.catch(() => {})
    return pending
  }

  async function runtimeNode() {
    const digest = (await readFile(join(serverRoot, '.runtime-node'), 'utf8')).trim()
    if (!/^[a-f0-9]{64}$/.test(digest)) {
      throw new Error('The installed Build has an invalid runtime marker.')
    }
    const node = join(launcherRoot, 'out', 'runtimes', 'node-' + digest, 'node.exe')
    if (!(await stat(node)).isFile()) {
      throw new Error('The installed Build runtime is missing.')
    }
    return node
  }

  function assertCurrent(session) {
    if (closed || !sessionCurrent(session) || typeof session.userId !== 'string' ||
        typeof session.organizationId !== 'string' || !session.userId || !session.organizationId) {
      throw permissionError()
    }
  }

  async function profileFor(session) {
    const id = createHash('sha256')
      .update(JSON.stringify(['orca-christopher-v1', session.organizationId, session.userId]))
      .digest('hex')
      // Why cut: Windows SQLite fails past 260 characters, and a full digest leaves too little room.
      .slice(0, 32)
    const profile = join(profiles, id)
    await mkdir(profile, { recursive: true })
    const expected = join(await realpath(profiles), id)
    if ((await realpath(profile)).toLowerCase() !== expected.toLowerCase()) {
      throw new Error('The Christopher profile is redirected.')
    }
    return profile
  }

  function runtimeEnv(profile) {
    const env = { ...process.env, ORCA_USER_DATA: profile, ORCA_USER_DATA_PATH: profile }
    for (const name of [
      'ORCA_TERMINAL_HANDLE', 'ORCA_ENVIRONMENT', 'ORCA_PAIRING_CODE',
      'ORCA_LAPTOP_GATE_TOKEN', 'ORCA_LAPTOP_UPDATE_PORT', 'ORCA_LAPTOP_UPDATE_TOKEN'
    ]) delete env[name]
    return env
  }

  async function start(session) {
    assertCurrent(session)
    const profile = await profileFor(session)
    const node = await runtimeNode()
    const token = randomBytes(32).toString('hex')
    assertCurrent(session)
    const process_ = spawn(node, [
      join(serverRoot, 'orcad-server.js'), '--json', '--bind', loopback, '--port', '0',
      '--refuse-public', '--no-pairing', '--web-client-root', webRoot
    ], {
      cwd: launcherRoot,
      env: {
        ...runtimeEnv(profile),
        ORCA_LAPTOP_GATE_TOKEN: token,
        ORCA_LAPTOP_UPDATE_PORT: String(updateBroker.port),
        ORCA_LAPTOP_UPDATE_TOKEN: updateBroker.token,
        // This server stops when the channel closes, so it can never outlive Christopher mode.
        ORCA_SERVE_SUPERVISOR_IPC: '1'
      },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'inherit', 'ipc']
    })
    const instance = { session, profile, node, token, process_, port: null, didExit: false }
    active = instance
    const reader = createInterface({ input: process_.stdout })
    let resolveExit
    instance.exited = new Promise((resolve) => { resolveExit = resolve })
    function onExit(result) {
      instance.didExit = true
      reader.close()
      resolveExit(result)
    }
    process_.once('error', () => onExit({ code: null, signal: 'spawn error' }))
    process_.once('exit', (code, signal) => onExit({ code, signal }))

    const ready = new Promise((resolve) => {
      reader.on('line', (line) => {
        try {
          const message = JSON.parse(line)
          if (message.type === 'orca_server_ready') resolve(message.boundEndpoint)
        } catch {
          // orcad's stdout can contain runtime diagnostics. Only readiness JSON is consumed.
        }
      })
    })
    let deadline
    try {
      const bound = await Promise.race([
        ready,
        instance.exited.then(() => { throw new Error('Orca exited before the local profile was ready.') }),
        new Promise((_, reject) => {
          deadline = setTimeout(() => reject(new Error('Orca profile startup timed out.')), 30_000)
        })
      ])
      const url = new URL(bound)
      if (url.hostname !== loopback || !url.port) {
        throw new Error('Orca did not start on a loopback address.')
      }
      instance.port = Number(url.port)
      assertCurrent(session)
      return instance
    } catch (error) {
      await stopActive()
      throw error
    } finally {
      clearTimeout(deadline)
    }
  }

  async function stopActive() {
    const instance = active
    if (!instance) return
    if (instance.didExit) {
      active = undefined
      return
    }
    if (instance.process_.connected) {
      instance.process_.disconnect()
    }
    // Why kill at the deadline: the launcher's update needs these files released.
    const deadline = setTimeout(() => instance.process_.kill(), 20_000)
    await instance.exited
    clearTimeout(deadline)
    active = undefined
  }

  async function routeFor(session) {
    assertCurrent(session)
    if (active?.session !== session || active.didExit || active.port === null) {
      await stopActive()
      assertCurrent(session)
      await start(session)
    }
    return active
  }

  return {
    configure(options) {
      frontPort = options.frontPort
      sessionCurrent = options.current
    },
    async route(session) {
      const instance = await sequential(() => routeFor(session))
      return { port: instance.port, token: instance.token }
    },
    owns(session) {
      return !closed && active?.session === session && !active.didExit
    },
    pair(session) {
      return sequential(async () => {
        const instance = await routeFor(session)
        const { stdout } = await exec(instance.node, [
          join(serverRoot, 'out', 'cli', 'index.js'),
          'pair', '--environment', 'local', '--address', loopback + ':' + frontPort, '--json'
        ], {
          cwd: launcherRoot, env: runtimeEnv(instance.profile), windowsHide: true,
          timeout: 10_000, maxBuffer: 32 * 1024
        })
        assertCurrent(session)
        const result = JSON.parse(stdout).result
        const url = new URL(result.pairingUrl)
        const pairing = url.searchParams.get('code')
        if (!result.available || result.scope !== 'runtime' ||
            url.protocol !== 'orca:' || url.hostname !== 'pair' ||
            !pairing || !/^[A-Za-z0-9_-]{10,16384}$/.test(pairing)) {
          throw new Error('Orca did not issue a local browser offer.')
        }
        const socket = new URL(JSON.parse(Buffer.from(pairing, 'base64url').toString('utf8')).endpoint)
        if (socket.protocol !== 'ws:' || socket.hostname !== loopback ||
            Number(socket.port) !== frontPort || socket.username || socket.password) {
          throw new Error('Orca did not issue a loopback browser offer.')
        }
        return pairing
      })
    },
    revoke(session) {
      if (closed) return
      void sequential(async () => {
        if (active?.session === session) await stopActive()
      }).catch(() => process.stderr.write('Could not stop a revoked Christopher session. New sessions remain isolated.\n'))
    },
    close() {
      closed = true
      return sequential(stopActive)
    }
  }
}
