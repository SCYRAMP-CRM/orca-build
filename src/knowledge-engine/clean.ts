export const REMOVED = '[removed]'

const NAMED =
  /(\b(?:pass(?:word|wd|code|phrase)?|pwd|secret|token|api[ _-]?key|access[ _-]?key|private[ _-]?key|client[ _-]?secret|otp|pin|cvv)\b["']?\s*(?:is|=|:|=>|\s-\s)\s*["']?)([^\s"',;<>]{3,})/gi
const PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bsk-(?:ant-|proj-|live-|test-)?[A-Za-z0-9_-]{16,}/g,
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{16,})/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAIza[A-Za-z0-9_-]{30,}/g,
  /\bnpm_[A-Za-z0-9]{30,}/g,
  /\bK00[0-9][A-Za-z0-9/+]{27}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
  /\b[A-Za-z0-9+/]{60,}={0,2}(?![A-Za-z0-9])/g
]
const IN_URL = /\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@]*:)([^\s/@]+)(@)/gi
const IN_QUERY =
  /([?&](?:key|token|sig|signature|secret|password|auth|access_token|X-Amz-(?:Signature|Credential|Security-Token))=)([^&\s#]+)/gi

/** Takes passwords, tokens and keys out of a text. Run before storing it and before any model sees it. */
export function clean(text: string): string {
  let out = text.replace(IN_URL, `$1${REMOVED}$3`).replace(IN_QUERY, `$1${REMOVED}`)
  for (const pattern of PATTERNS) {
    out = out.replace(pattern, REMOVED)
  }
  return out.replace(NAMED, (whole, label: string, value: string) =>
    value.startsWith('[removed') || isPlainWord(label, value) ? whole : label + REMOVED
  )
}

/** "the password is changed every month" is a sentence, not a password. */
function isPlainWord(label: string, value: string): boolean {
  const saidInWords = /\bis\s*["']?$/i.test(label)
  return saidInWords && /^[a-z]{2,}[.!?]?$/.test(value) && PLAIN.has(value.replace(/[.!?]$/, ''))
}

const PLAIN = new Set(
  'a an the in on at not now never always changed kept stored needed required wrong right old new missing lost set reset hidden safe shared only for with too very still also used sent'.split(
    ' '
  )
)

const SECRET_FIELD =
  /(pass(word|wd|code)?|secret|token|api_?key|private_?key|access_?key|credential|otp|session|hash|salt)/i

/** Drops secret fields and cleans every text in a record, at any depth. */
export function cleanRecord(value: unknown): unknown {
  if (typeof value === 'string') {
    return clean(value)
  }
  if (Array.isArray(value)) {
    return value.map(cleanRecord)
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SECRET_FIELD.test(key))
        .map(([key, inner]) => [key, cleanRecord(inner)])
    )
  }
  return value
}
