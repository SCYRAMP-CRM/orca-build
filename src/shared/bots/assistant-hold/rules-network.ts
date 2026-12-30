// curl, wget and the PowerShell web commands: reading a page is fine; sending something out is not.
import { type Hold, hold } from './types'
import { PAY_FREE_PUBLIC_HOSTS } from './tool-names'
import type { Word } from './shell-parse'

const WEB = new Set([
  'curl',
  'wget',
  'invoke-webrequest',
  'iwr',
  'invoke-restmethod',
  'irm',
  'http',
  'https',
  'httpie',
  'xh',
  'start-bitstransfer'
])
const LOCAL_HOST = /^(127\.\d+\.\d+\.\d+|localhost|\[?::1\]?|0\.0\.0\.0)$/i

function hostOf(text: string): string | null {
  const match =
    /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^/@\s]*@)?(\[[^\]]+\]|[A-Za-z0-9.-]+)(?::\d+)?(?:[/?#].*)?$/i.exec(
      text
    )
  return match ? match[1]!.toLowerCase() : null
}

export function networkHold(name: string, args: readonly Word[]): Hold | null {
  if (!WEB.has(name)) {
    return null
  }
  const texts = args.map((a) => a.text)
  const lower = texts.map((t) => t.toLowerCase())
  const methodAt = lower.findIndex((t) => /^(-x|--request|-method|--method)$/.test(t))
  const attached = texts.find((t) => /^(-X.+|--method=.+|--request=.+|-Method[:=].+)$/i.test(t))
  const method = (
    attached
      ? attached.replace(/^(-X|--method=|--request=|-Method[:=])/i, '')
      : (texts[methodAt + 1] ?? '')
  ).toUpperCase()
  const sendsBody = lower.some(
    (t, i) =>
      /^(-d|--data|--data-raw|--data-binary|--data-urlencode|--data-ascii|--form|--form-string|--upload-file|--json|--post-data|--post-file|--body-data|--body-file|-body|-infile|-form|-inputfile)$/i.test(
        t
      ) ||
      (name === 'curl' && /^(-F|-T)$/.test(texts[i]!)) ||
      /^(--data|--form|--json|--post-data|--post-file|--body)(=|$)/i.test(t) ||
      (name === 'curl' && /^-[a-zA-Z]*[dFT][a-zA-Z]*$/.test(texts[i]!))
  )
  const otherMethod = (methodAt !== -1 || attached !== undefined) && !/^(GET|HEAD)$/.test(method)
  const bareHttpie =
    (name === 'http' || name === 'https' || name === 'httpie' || name === 'xh') &&
    lower.some((t) => /^(post|put|patch|delete)$/.test(t))
  if (!sendsBody && !otherMethod && !bareHttpie) {
    return null
  }
  const urls = texts.filter(
    (t) =>
      /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ||
      /^(localhost|127\.|\[::1\])/i.test(t) ||
      /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(:\d+)?([/?#]|$)/.test(t)
  )
  const hosts = urls.map(hostOf).filter((h): h is string => h !== null)
  if (hosts.length > 0 && hosts.every((h) => LOCAL_HOST.test(h))) {
    return null
  }
  const target = hosts[0] ?? 'a web address that Orca cannot see'
  if (hosts.some((h) => PAY_FREE_PUBLIC_HOSTS.some((p) => h === p || h.endsWith(`.${p}`)))) {
    return hold('public', `Upload to a public site (${target})`)
  }
  return hold('person', `Send data to ${target}`)
}
