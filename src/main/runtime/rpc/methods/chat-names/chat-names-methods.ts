import { defineMethod } from '../../core'
import { chatNamesServiceFor } from '../../../../chat-names/chat-names-host'
import type { ChatNamesStatus } from '../../../../../shared/chat-names/chat-names-contract'
import { ChatNamesConnectParams } from '../../../../../shared/rpc-contract/chat-names/chat-names-params'

/** Step 5: connect this computer with a code, and read its copy of the list. The code is never
 *  returned. */
export const CHAT_NAMES_METHODS = [
  defineMethod({
    name: 'chatNames.status',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }): Promise<ChatNamesStatus> =>
      chatNamesServiceFor(runtime).status()
  }),
  defineMethod({
    name: 'chatNames.connect',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: ChatNamesConnectParams,
    handler: (params, { runtime }) => chatNamesServiceFor(runtime).connect(params.code)
  }),
  defineMethod({
    name: 'chatNames.disconnect',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: null,
    handler: (_params, { runtime }) => chatNamesServiceFor(runtime).disconnect()
  })
]
