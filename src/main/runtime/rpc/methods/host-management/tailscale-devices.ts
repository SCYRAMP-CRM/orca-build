import { z } from 'zod'
import { runProcess } from '@orca/process-host'
import { defineMethod } from '../../core'

export type OnlineTailscaleDevice = {
  name: string
  os: string
  isOrcaHost: boolean
}

const tailscaleNode = z.object({
  ID: z.string().optional(),
  HostName: z.string().optional(),
  OS: z.string().optional(),
  Online: z.boolean().optional()
})
type TailscaleNode = z.infer<typeof tailscaleNode>
const tailscaleStatus = z.object({
  BackendState: z.string(),
  Self: tailscaleNode.optional(),
  Peer: z.record(z.string(), tailscaleNode).optional()
})

function onlineDevice(node: TailscaleNode, isOrcaHost: boolean): OnlineTailscaleDevice | null {
  if (node.Online !== true || typeof node.HostName !== 'string' || !node.HostName.trim()) {
    return null
  }
  return {
    name: node.HostName.trim(),
    os: typeof node.OS === 'string' && node.OS.trim() ? node.OS.trim() : 'Unknown OS',
    isOrcaHost
  }
}

export function onlineTailscaleDevices(raw: unknown): OnlineTailscaleDevice[] {
  const parsed = tailscaleStatus.safeParse(raw)
  if (!parsed.success) {
    throw new Error('Tailscale status is unavailable.')
  }
  if (parsed.data.BackendState !== 'Running') {
    throw new Error('Tailscale is not running on the Orca host.')
  }
  const devices: OnlineTailscaleDevice[] = []
  const seen = new Set<string>()
  const add = (node: TailscaleNode | undefined, key: string, isOrcaHost: boolean): void => {
    if (!node) {
      return
    }
    const device = onlineDevice(node, isOrcaHost)
    const id = typeof node.ID === 'string' && node.ID ? node.ID : key
    if (!device || seen.has(id)) {
      return
    }
    seen.add(id)
    devices.push(device)
  }
  add(parsed.data.Self, 'self', true)
  for (const [key, peer] of Object.entries(parsed.data.Peer ?? {})) {
    add(peer, key, false)
  }
  return devices.sort(
    (a, b) => Number(b.isOrcaHost) - Number(a.isOrcaHost) || a.name.localeCompare(b.name)
  )
}

export async function readOnlineTailscaleDevices(): Promise<OnlineTailscaleDevice[]> {
  let stdout: string
  try {
    const result = await runProcess({
      program: process.platform === 'win32' ? 'tailscale.exe' : 'tailscale',
      args: ['status', '--json'],
      timeoutMs: 8_000,
      maxOutputBytes: 2 * 1024 * 1024,
      killOnOutputLimit: true
    })
    if (result.code !== 0 || result.timedOut || result.outputTruncated) {
      throw new Error('Tailscale status failed.')
    }
    stdout = result.stdout
  } catch {
    throw new Error('Could not read Tailscale status on the Orca host.')
  }
  try {
    return onlineTailscaleDevices(JSON.parse(stdout))
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Tailscale ')) {
      throw error
    }
    throw new Error('Could not read Tailscale status on the Orca host.')
  }
}

export const TAILSCALE_DEVICE_METHODS = [
  defineMethod({
    name: 'host.tailscale.onlineDevices',
    permission: 'host-admin',
    share: 'not-shared',
    params: null,
    handler: async (_params, context) => {
      if (
        context.callerScope &&
        context.callerScope.kind !== 'owner' &&
        context.callerScope.kind !== 'runtime-paired'
      ) {
        throw new Error('Only the Orca host owner can view devices.')
      }
      return readOnlineTailscaleDevices()
    }
  })
]
