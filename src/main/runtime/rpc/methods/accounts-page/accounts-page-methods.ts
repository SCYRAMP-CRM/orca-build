// The owner's Accounts page. Its records are personal, so only the owner's own Orca reads them: not
// an agent's CLI, not a teammate or another account's device, and not a phone (no screen there yet).
import {
  AccountsListParams,
  AccountsPingParams
} from '../../../../../shared/rpc-contract/accounts-page/accounts-page-params'
import {
  accountsStatus,
  listAccounts,
  listAccountsDatabases,
  pingAccountsDatabase
} from '../../../../accounts-page/accounts-page-service'
import { getAppEnvironment } from '../../../../../shared/app-lifecycle/app-environment'
import { defineMethod, InvalidArgumentError, type RpcContext } from '../../core'
import { ownerOnly } from '../bots-caller-gates'
import { pairedPersonOf } from '../bots-items-owner-person'

const REFUSAL = 'Only the owner of this Orca can see its Accounts page.'

function dataDirFor(context: RpcContext): string {
  ownerOnly(context, REFUSAL)
  const scope = context.callerScope?.kind
  if ((scope && scope !== 'owner' && scope !== 'runtime-paired') || pairedPersonOf(context)) {
    throw new InvalidArgumentError(REFUSAL)
  }
  return getAppEnvironment().getPath('userData')
}

export const ACCOUNTS_PAGE_METHODS = [
  defineMethod({
    name: 'accountsPage.status',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: null,
    handler: async (_params, context) => accountsStatus(dataDirFor(context))
  }),
  defineMethod({
    name: 'accountsPage.list',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: AccountsListParams,
    handler: async ({ tab }, context) => listAccounts(dataDirFor(context), tab)
  }),
  defineMethod({
    name: 'accountsPage.databases',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: null,
    handler: async (_params, context) => listAccountsDatabases(dataDirFor(context))
  }),
  defineMethod({
    name: 'accountsPage.ping',
    permission: 'accounts-admin',
    share: 'not-shared',
    params: AccountsPingParams,
    handler: async ({ key }, context) => {
      const ping = await pingAccountsDatabase(dataDirFor(context), key)
      if (!ping) {
        throw new InvalidArgumentError('There is no such database here.')
      }
      return ping
    }
  })
]
