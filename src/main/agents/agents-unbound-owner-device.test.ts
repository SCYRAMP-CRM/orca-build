import { join, resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { afterEach, expect, it, vi } from 'vitest'
import * as paths from '../orca-profiles/profile-storage-paths'
import { agentsServiceFor, closeAgentsServices, resolveAgentActor } from './agents-host'
import { AGENTS_METHODS } from '../runtime/rpc/methods/agents/agents-methods'
import * as entries from '../worker-threads/worker-thread-entry-path'
import { makeTestBot } from '../bots/bot.test-fixture'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { createQueuedMessageTestRig } from '../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig.test-fixture'
import type { QueuedMessageTestRig } from '../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig.test-fixture'
import type { RpcCallerScope } from '../runtime/rpc/callers/rpc-caller-scope'

// A browser signed in as the recorded owner, and any other paired device that already has full host rights, gets a
// device of its own that nobody binds. Agents must treat that device as the owner and must not write a row for it.
let rig: QueuedMessageTestRig | undefined

afterEach(async () => {
  await closeAgentsServices()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await rig?.dispose()
  rig = undefined
})

async function profile(options: { owner?: boolean } = {}) {
  rig = await createQueuedMessageTestRig({
    location: {
      workspaceKind: 'folder',
      workspaceId: 'folder:one',
      executionHostId: 'local',
      wslDistro: null
    }
  })
  const bot = makeTestBot({ id: 'bot', folderWorkspaceId: 'one' })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the list the Agents ports read.
  const runtime = {
    ensureStructuredAgentSessionHost: async () => {},
    listAutomations: () => [],
    bots: { list: () => [bot] },
    lookAround: { botOfLook: () => null, botOfTidyUp: () => null }
  } as unknown as OrcaRuntimeService
  const root = rig.root
  const output = join(root, 'bots-db-worker-entry.js')
  await build({
    entryPoints: [resolve('src/main/bots/db-worker/bots-db-worker-entry.ts')],
    outfile: output,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    logLevel: 'silent'
  })
  vi.spyOn(entries, 'resolveWorkerThreadEntryPath').mockReturnValue(output)
  vi.spyOn(paths, 'getProfileUserDataPath').mockReturnValue(root)
  for (const name of ['STORE', 'CACHE', 'PENDING']) {
    vi.stubEnv(`ORCA_AGENTS_${name}_ROOT`, join(root, name))
  }
  const client = await agentsServiceFor(runtime)
  const owner = options.owner === false ? null : await client.remote.ensureOwnerUser('one', 'Owner')
  return { root, runtime, client, owner }
}

type Runtime = Awaited<ReturnType<typeof profile>>['runtime']
const local = (runtime: Runtime) => ({
  runtime,
  callerScope: { kind: 'owner' as const },
  caller: { kind: 'local-cli' as const }
})
const paired = (
  runtime: Runtime,
  pairedDeviceId: string,
  scope: RpcCallerScope = { kind: 'runtime-paired', grants: [], browser: true },
  extra: { pairedDeviceParentId?: string } = {}
) => ({ runtime, pairedDeviceId, callerScope: scope, clientKind: 'runtime' as const, ...extra })
const bindingsFile = async (root: string, body: unknown) => {
  await mkdir(join(root, 'agents'), { recursive: true })
  await writeFile(join(root, 'agents', 'device-bindings.json'), JSON.stringify(body))
}
const rows = (client: Awaited<ReturnType<typeof agentsServiceFor>>) =>
  [
    client.current().deviceRole('browser-1'),
    client.current().actorOfDevice('browser-1'),
    client.current().isDeviceTrusted('browser-1')
  ] as const

// Each way a signed-in owner's runtime device reaches this host. Only the scope stamp differs, never who may act.
const WAYS_IN: [string, RpcCallerScope][] = [
  ['local entry (127.0.0.1 browser)', { kind: 'runtime-paired', grants: [], browser: true }],
  ['direct entry / ts.net / Headscale name', { kind: 'runtime-paired', grants: [], browser: true }],
  ["Dev's connector", { kind: 'runtime-paired', grants: [], browser: true }],
  ['older paired desktop', { kind: 'runtime-paired', grants: ['desktop-control'] }]
]

it.each(WAYS_IN)(
  '%s: an unbound device with full rights acts as the owner and no row is written',
  async (_way, scope) => {
    const { runtime, client, owner } = await profile()
    const actor = await resolveAgentActor(client, paired(runtime, 'browser-1', scope))
    expect(actor).toEqual(owner)
    expect(actor.deviceId).toBeUndefined()
    // The worker accepts that actor as the signed-in owner: whoami and the owner-only check pass.
    const who = AGENTS_METHODS.find((method) => method.name === 'agents.whoami')!
    await expect(
      who.handler(undefined, paired(runtime, 'browser-1', scope))
    ).resolves.toMatchObject({
      userId: 'one',
      role: 'owner'
    })
    expect(rows(client)).toEqual([null, null, false])
    expect(client.current().isProvisioned()).toBe(false)
  }
)

it('a new browser after a restart of the server acts as the owner again', async () => {
  const { runtime, client } = await profile()
  await resolveAgentActor(client, paired(runtime, 'browser-1'))
  await closeAgentsServices()
  const reopened = await agentsServiceFor(runtime)
  await expect(resolveAgentActor(reopened, paired(runtime, 'browser-2'))).resolves.toMatchObject({
    userId: 'one',
    role: 'owner'
  })
  expect(reopened.current().actorOfDevice('browser-2')).toBeNull()
})

it('a device that the owner listed as trusted acts as the owner too', async () => {
  const { root, runtime, client } = await profile()
  await bindingsFile(root, { trusted: ['browser-1'] })
  await expect(resolveAgentActor(client, paired(runtime, 'browser-1'))).resolves.toMatchObject({
    userId: 'one',
    role: 'owner'
  })
})

it('does not create an owner on a host that has none and was provisioned by a file', async () => {
  const { root, runtime, client } = await profile({ owner: false })
  await bindingsFile(root, { trusted: ['browser-1'] })
  await expect(resolveAgentActor(client, paired(runtime, 'browser-1'))).rejects.toMatchObject({
    code: 'unauthenticated'
  })
  expect(client.current().ownerActor()).toBeNull()
})

it('a host that was never provisioned and has no owner still makes the one owner, as the local owner does', async () => {
  const { runtime, client } = await profile({ owner: false })
  await expect(resolveAgentActor(client, paired(runtime, 'browser-1'))).resolves.toMatchObject({
    userId: 'owner',
    role: 'owner'
  })
})

it('refuses every kind of device that is not the owner exactly as before', async () => {
  const { root, runtime, client, owner } = await profile()
  const bind = AGENTS_METHODS.find((method) => method.name === 'agents.users.bind')!
  await bind.handler(
    { deviceId: 'member-device', userId: 'ravi', displayName: 'Ravi', role: 'member' },
    local(runtime)
  )
  // A member keeps being the member, never the owner.
  await expect(resolveAgentActor(client, paired(runtime, 'member-device'))).resolves.toMatchObject({
    userId: 'ravi',
    role: 'member',
    deviceId: 'member-device'
  })
  // A revoked device.
  await client.remote.unbindDevice(owner!, 'revoked-device')
  await expect(resolveAgentActor(client, paired(runtime, 'revoked-device'))).rejects.toMatchObject({
    code: 'revoked'
  })
  // A child of a paired desktop (a relayed web client).
  await expect(
    resolveAgentActor(
      client,
      paired(runtime, 'browser-1', undefined, { pairedDeviceParentId: 'desktop' })
    )
  ).rejects.toMatchObject({ code: 'unauthenticated' })
  // A phone, and a share device of one bot.
  await expect(
    resolveAgentActor(client, paired(runtime, 'phone-1', { kind: 'mobile' }))
  ).rejects.toMatchObject({ code: 'unauthenticated' })
  await expect(
    resolveAgentActor(
      client,
      paired(runtime, 'share-1', { kind: 'bot-share', botId: 'bot', accountId: 'nobody' })
    )
  ).rejects.toMatchObject({ code: 'unauthenticated' })
  // No device at all behind the call.
  await expect(
    resolveAgentActor(client, { runtime, callerScope: { kind: 'runtime-paired', grants: [] } })
  ).rejects.toMatchObject({ code: 'unauthenticated' })
  // A damaged bindings file gives nobody new rights.
  await mkdir(join(root, 'agents'), { recursive: true })
  await writeFile(join(root, 'agents', 'device-bindings.json'), '{ not json')
  await expect(resolveAgentActor(client, paired(runtime, 'browser-1'))).rejects.toMatchObject({
    code: 'unauthenticated'
  })
})

it('refuses a device that the file left out once the host is provisioned, and one the file revokes', async () => {
  const { root, runtime, client } = await profile()
  await bindingsFile(root, {
    devices: [{ deviceId: 'ravi-device', userId: 'ravi', displayName: 'Ravi' }],
    revoked: ['gone-device'],
    trusted: ['own-device']
  })
  // Provisioned: a device nobody listed is restricted, so it is not the owner.
  await expect(resolveAgentActor(client, paired(runtime, 'browser-1'))).rejects.toMatchObject({
    code: 'unauthenticated'
  })
  await expect(resolveAgentActor(client, paired(runtime, 'gone-device'))).rejects.toMatchObject({
    code: 'revoked'
  })
  await expect(resolveAgentActor(client, paired(runtime, 'ravi-device'))).resolves.toMatchObject({
    userId: 'ravi',
    role: 'member'
  })
  await expect(resolveAgentActor(client, paired(runtime, 'own-device'))).resolves.toMatchObject({
    role: 'owner'
  })
})
