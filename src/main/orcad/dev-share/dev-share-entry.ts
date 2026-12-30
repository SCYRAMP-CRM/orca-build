import { restrictBotHostToReplies } from '../../bots/bot-read-only-mode'
import { WebSocketServer } from 'ws'
import { resolve } from 'node:path'
import { realpath } from 'node:fs/promises'
import { startBackendCore } from '../../backend/core-runtime'
import {
  installOrcadHostAdapters,
  prepareOrcadSecretStore,
  runOrcadQuitHandlers
} from '../host-runtime/orcad-host-adapters'
import { prepareOrcadCliLauncher } from '../serve-startup/orcad-cli-launcher'
import { createDevShareRuntime } from './dev-share-runtime'

export async function startDevShareHost(directory: string) {
  const profile = process.env.ORCA_USER_DATA
  if (
    profile !== resolve(directory, 'profile') ||
    (await realpath(profile)) !== profile ||
    process.env.ORCA_USER_DATA_PATH !== profile
  ) {
    throw new Error('Isolated Dev profile required')
  }
  restrictBotHostToReplies()
  let access: ReturnType<typeof createDevShareRuntime> | undefined
  const userDataPath = resolve(directory, 'profile')
  installOrcadHostAdapters()
  const instance = await startBackendCore({
    userDataPath,
    supervised: false,
    options: { noPairing: true, bind: '127.0.0.1', refusePublic: true, port: 0 },
    prepareCliLauncher: prepareOrcadCliLauncher,
    prepareSecrets: async () => {
      if (!(await prepareOrcadSecretStore(resolve(directory, 'private'), userDataPath))) {
        throw new Error('Isolated Dev storage unavailable')
      }
    },
    runQuitHandlers: runOrcadQuitHandlers,
    exposeRuntime: (runtime) => {
      access = createDevShareRuntime(runtime)
    }
  })
  if (!access) {
    await instance.stop()
    throw new Error('Isolated Dev runtime unavailable')
  }
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 2048,
    perMessageDeflate: false
  })
  return {
    runtime: access,
    sockets,
    stop: () => {
      sockets.close()
      return instance.stop()
    }
  }
}
