import { dateWords } from '../../../../shared/accounts-tabs/accounts-table'

export function disabledWords(at: string | null | undefined): string {
  const when = dateWords(at)
  return when === '—' ? 'Disabled' : `Disabled ${when}`
}
