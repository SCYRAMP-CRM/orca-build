// Seals small texts (the saved database connection, the ENV key) for this Windows user, with the host's secret store. Nothing
// is written unsealed: when the host cannot seal, saving is refused.
import { getSecretStore } from '../../shared/secure-storage/secret-store'
import { AccountsHttpError } from './errors'

export type Sealer = {
  seal(text: string): Promise<string>
  open(sealed: string): Promise<string>
}

export function secretStoreSealer(): Sealer {
  return {
    async seal(text) {
      const store = getSecretStore()
      if (!store.isEncryptionAvailable() || store.describeSealing?.().kind === 'none') {
        throw new AccountsHttpError(
          'unavailable',
          'This computer cannot protect a saved secret for your Windows user, so nothing was saved.'
        )
      }
      const sealed = store.encryptStringAsync
        ? await store.encryptStringAsync(text)
        : store.encryptString(text)
      return sealed.toString('base64')
    },
    async open(sealed) {
      const store = getSecretStore()
      const cipher = Buffer.from(sealed, 'base64')
      return store.decryptStringAsync
        ? store.decryptStringAsync(cipher)
        : store.decryptString(cipher)
    }
  }
}
