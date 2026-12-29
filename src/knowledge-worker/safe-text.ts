import { clean, REMOVED } from '../knowledge-engine/clean.ts'

// The engine's own cleaning takes out what has a known shape. A chat holds more: codes, card and bank numbers, passwords said in
// words or typed in a command. This is the second sieve in front of every model and every store. What it is not sure about goes
// out with its whole line: a lost line costs nothing, a leaked password does.

const Q = `["'\`*_\\\\]*`
const SECRET_WORD =
  '(?:pass(?:word|wd|code|phrase|key)?|pwd|psw|pw|passwort|secret|token|credential|api[ _-]?key|apikey|access[ _-]?key|private[ _-]?key|secret[ _-]?key|account[ _-]?key|app[ _-]?key|encryption[ _-]?key|client[ _-]?secret|auth(?:orization|[ _-]?code|[ _-]?token)?|bearer|cookie|session[ _-]?(?:id|key|token)|otp|totp|mpin|upi[ _-]?pin|atm[ _-]?pin|pin(?:[ _-]?(?:code|number))?|cvv2?|cvc|2fa|recovery[ _-]?(?:code|key|phrase)|backup[ _-]?codes?|seed[ _-]?phrase|license[ _-]?key|join[ _-]?code|pairing[ _-]?code|connection[ _-]?string)'

/** `DB_PASSWORD = x`, `"password":"x y"`, `\"pwd\": \"x\"`, `password: x`; the value up to its closing quote or the next space. */
const ASSIGNED = new RegExp(
  `((?:[A-Za-z0-9]+[_.-])*${SECRET_WORD}(?:[_.-][A-Za-z0-9]+)*s?${Q}\\s*(?:=>|:=|==|=|:|\\||\\t|\\s-+>|\\s-\\s|\\s–\\s)[\\s*_]*)(?:\\\\?"(?:[^"\\\\]|\\\\[^"])*\\\\?"|'[^']*'|\`[^\`]*\`|[^\\s,;<>"'{}]+)`,
  'gi'
)
/** `password is x`, `password for the server is x`, `password hai x`, `pin was 1234`, `use password x`. */
const SAID = new RegExp(
  `(\\b${SECRET_WORD}\\b(?:\\s+(?:for|of|to|on|in|ka|ki|ke)\\s+[^.:;\\n]{1,40}?)?\\s+(?:(?:is|was|has been|have been|got)\\s+(?:changed|set|reset|updated)\\s+to|is|was|are|hai|will be|changed to|set to|reset to|now|equals)\\s+(?:now\\s+|still\\s+)?)(\\S+)`,
  'gi'
)
/** A flag of a command: `-p secret`, `--password=secret`, `-u name:secret`, `/pass:secret`, `sshpass -p`, `PGPASSWORD=...`. */
const FLAGS = [
  /((?:^|\s)(?:--?|\/)(?:p|pw|pwd|pass|password|passwd|passphrase|token|secret|key|api-key|apikey|auth|otp|pin)[ =:]+)("[^"]*"|'[^']*'|\S+)/gi,
  /(\s-u\s+[^\s:]+:)(\S+)/gi,
  /(\s-p)([^\s\d-]\S{3,})/g,
  /((?:Authorization|Proxy-Authorization|Cookie|Set-Cookie|X-[A-Za-z-]*(?:Key|Token|Auth|Secret))["']?\s*:\s*)([^\n"']+)/gi,
  /(\bBasic\s+)([A-Za-z0-9+/=]{8,})/g,
  /(\bIDENTIFIED\s+BY\s+)("[^"]*"|'[^']*'|\S+)/gi
]
/** `pin 4821`, `password Sunny99`: a secret's name with a word next to it that holds a number. */
const NEXT_TO = new RegExp(`(\\b${SECRET_WORD}\\s+)(?=\\S*\\d)([^\\s,;]+)`, 'gi')
/** `use pin winter to open`: after these names even a plain word goes, unless it is one of the common ones. */
const NAMES_A_PASSWORD =
  /(\b(?:pass(?:word|wd|code|phrase)|pwd|otp|mpin|pin|cvv2?)s?[ \t]+)([^\s,;.|]{3,})/gi
/** Whole shapes the engine does not know. */
const SHAPES = [
  /\b(?:ya29|1\/\/0)[A-Za-z0-9._-]{15,}/g,
  /\b(?:rk|pk|sk|whsec|rzp|shp(?:at|ss|ca|pa))_(?:live_|test_)?[A-Za-z0-9]{10,}/g,
  /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g,
  /\bdop_v1_[a-f0-9]{40,}/g,
  /\bAC[a-f0-9]{32}\b/g,
  /\bhf_[A-Za-z0-9]{20,}/g,
  /\btskey-[A-Za-z0-9-]{10,}/g,
  /\bnapi_[A-Za-z0-9]{20,}/g,
  /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|rediss|amqps?|smtps?|ftps?):\/\/\S+/gi,
  /\bdata:[a-z/+.-]+;base64,\S+/gi,
  /-----BEGIN [^-]+-----[\s\S]*?(?:-----END [^-]+-----|$)/g
]
/** `482913 is your OTP`, `code 482-913`, `verification code: 48 29 13`, `G-482913`. */
const CODES = [
  /\b\d[\d -]{2,8}\d\b(?=\s+(?:is|as)\s+(?:your|the|my)\b[^.\n]{0,40}\b(?:otp|code|pin|password)\b)/gi,
  /(\b(?:otp|one[ -]?time (?:password|code)|(?:verification|security|login|sign[ -]?in|confirmation|access|auth(?:entication)?|invite|unlock)\s+(?:code|pin|number)|code)\b[^\n\d]{0,30}?)(\b(?=[A-Z0-9 -]*\d)[A-Z0-9]{2,4}[ -]?[A-Z0-9]{2,4}\b)/gi,
  /\bG-\d{6}\b/g
]
const BANK_WORD =
  /\b(?:a\/?c|acc(?:oun)?t|bank|ifsc|iban|swift|upi|card|debit|credit|visa|master ?card|rupay|amex|cvv|expiry|aadhaa?r|pan|passport)\b/i

const COMMON = new Set(
  'the a an and or not in on at to of for with by from as if when now never always changed kept stored needed required wrong right old new missing lost set reset hidden safe shared only too very still also used sent empty blank unknown same different there here this that it what which who how why where being going correct incorrect invalid valid expired null none undefined true false string number yes no ok done asked given saved removed encrypted hashed checked working broken'.split(
    ' '
  )
)
const bare = (word: string): string => word.replace(/^["'`(]+|["'`).,;:!?]+$/g, '')

function luhn(digits: string): boolean {
  let sum = 0
  for (let i = 0; i < digits.length; i += 1) {
    let n = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) {
      n = n * 2 > 9 ? n * 2 - 9 : n * 2
    }
    sum += n
  }
  return sum % 10 === 0
}

/** How to reach a person stays in the CRM: e-mail addresses and telephone numbers go out of every text. */
const EMAIL = /[\p{L}\p{N}._%+-]+\s?(?:@|\(at\)|\[at\])\s?[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/giu
const LANDLINE =
  /(\b(?:ph(?:one)?|tel(?:ephone)?|mob(?:ile)?|cell|call|whats ?app|contact(?: no| number)?|number|no)\b[.:\s-]{0,4})(\+?\d[\d ()./-]{5,}\d)/gi

/** Card numbers, bank accounts, IBAN, identity numbers, and every run of ten digits or more, which is a telephone number or no knowledge. */
function takeNumbers(line: string): string {
  const bank = BANK_WORD.test(line)
  return line
    .replace(EMAIL, REMOVED)
    .replace(LANDLINE, (whole, label: string, value: string) =>
      value.replace(/\D/g, '').length >= 7 && !/^\d{4}-\d{2}-\d{2}/.test(value)
        ? label + REMOVED
        : whole
    )
    .replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g, REMOVED)
    .replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g, REMOVED)
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, REMOVED)
    .replace(/\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b/g, REMOVED)
    .replace(/(?<![\d.])(?:\+ ?)?\(?\d(?:[ ().-]{0,2}\d){8,18}(?![\d])/g, (found) => {
      const digits = found.replace(/\D/g, '')
      if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) {
        return REMOVED
      }
      return digits.length >= 10 || (bank && digits.length >= 9) ? REMOVED : found
    })
}

/** A word that looks made by a machine or chosen as a password: long and mixed, with no reading. */
function odd(word: string): boolean {
  const w = bare(word)
  if (
    w.length < 8 ||
    w.startsWith('[removed') ||
    /^https?:\/\//i.test(w) ||
    /^[\w.+-]+@[\w-]+\.[\w.]+$/.test(w)
  ) {
    return false
  }
  if (/^[\w.-]+[\\/][\w\\/. -]+$/.test(w) || /^[a-z0-9]+(?:[-_.][a-z0-9]+)+$/.test(w)) {
    return /[A-Fa-f0-9]{24,}/.test(w)
  }
  const kinds =
    Number(/[a-z]/.test(w)) +
    Number(/[A-Z]/.test(w)) +
    Number(/\d/.test(w)) +
    Number(/[^A-Za-z0-9]/.test(w))
  if (/^[A-Fa-f0-9]{32,}$/.test(w) || (w.length >= 40 && /\d/.test(w) && /[a-z]/i.test(w))) {
    return true
  }
  // Abc#1234, Tr0ub4dor&3: letters, digits and a sign inside one word.
  if (kinds === 4 && /[@#$%^&*!?~+=]/.test(w.slice(1))) {
    return true
  }
  const swaps = (w.match(/[A-Za-z]\d|\d[A-Za-z]/g) ?? []).length
  const humps = (w.match(/[a-z][A-Z]/g) ?? []).length
  return (
    w.length >= 16 && (humps >= 5 || (kinds >= 3 && (swaps >= 3 || (swaps >= 1 && humps >= 3))))
  )
}

/** A record's own number is no telephone number: it is what holds the records together. */
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
/** A time as the database writes it. */
const TIME = /^\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+(?:Z|[+-][\d:]+)?)?$/

const NEAR_SECRET = new RegExp(`\\b${SECRET_WORD}\\b`, 'i')

/** Takes every secret out. A line that still looks doubtful is left out whole. */
export function safeText(text: string): string {
  let out = text.normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
  for (const shape of SHAPES) {
    out = out.replace(shape, REMOVED)
  }
  for (const flag of FLAGS) {
    out = out.replace(flag, (whole, label: string, value: string) =>
      /^\d{1,5}$/.test(value) && /-p[ =:]*$/i.test(label) ? whole : label + REMOVED
    )
  }
  out = out.replace(ASSIGNED, (_whole, label: string) => label + REMOVED)
  out = out.replace(SAID, (whole, label: string, value: string) =>
    COMMON.has(bare(value).toLowerCase()) ? whole : label + REMOVED
  )
  out = out.replace(NEXT_TO, (_whole, label: string) => label + REMOVED)
  out = out.replace(NAMES_A_PASSWORD, (whole, label: string, value: string) =>
    COMMON.has(bare(value).toLowerCase()) ? whole : label + REMOVED
  )
  for (const code of CODES) {
    out = out.replace(code, (...found) => (typeof found[1] === 'string' ? found[1] : '') + REMOVED)
  }
  out = clean(out)
  return out
    .split('\n')
    .map(takeNumbers)
    .filter((line) => !doubtful(line))
    .join('\n')
    .replace(/(?:\[removed\]\S*\s*){2,}/g, `${REMOVED} `)
    .trim()
}

function doubtful(line: string): boolean {
  const words = line.split(/[\s,;|<>{}()[\]"'`=]+/).filter(Boolean)
  if (words.some(odd)) {
    return true
  }
  // A line that names a secret and still holds a word that is neither plain text nor a plain number: `login admin / Sunny99`.
  return (
    NEAR_SECRET.test(line) &&
    words.some(
      (w) =>
        bare(w).length >= 5 &&
        /[A-Za-z]/.test(w) &&
        /\d/.test(w) &&
        !/^(?:v?\d+[a-z]{0,2}|[a-z]+-?\d{1,2})$/.test(bare(w))
    )
  )
}

const SECRET_FIELD =
  /(?:pass(?:word|wd|code|phrase)?|secret|token|api_?key|private_?key|access_?key|credential|ciphertext|otp|session|hash|salt|cvv|\bpin\b|creds|env_content|account_number|ifsc|iban|bank_details|pan_n|aadha|phone|mobile|whats_?app|e_?mail)/i

/** A record without its secret fields, every text in it cleaned, at any depth; a text that is itself JSON is opened too. */
export function safeRecord(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') {
    if (UUID.test(value) || TIME.test(value)) {
      return value
    }
    const inner = depth < 6 ? asJson(value) : undefined
    return inner === undefined ? safeText(value) : safeRecord(inner, depth + 1)
  }
  if (Array.isArray(value)) {
    return value.map((entry) => safeRecord(entry, depth + 1))
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SECRET_FIELD.test(key))
        .map(([key, entry]) => [key, safeRecord(entry, depth + 1)])
    )
  }
  return value
}

function asJson(text: string): object | undefined {
  if (!/^\s*[[{]/.test(text)) {
    return undefined
  }
  try {
    const value: unknown = JSON.parse(text)
    return value && typeof value === 'object' ? value : undefined
  } catch {
    return undefined
  }
}

const ACCESS =
  /\b(?:sign(?:ed|ing|s)?[ -]?(?:in|on)|log(?:ged|ging|s)?[ -]?(?:in|on)|pass ?(?:word|code|phrase)s?|credentials?|otp|one[ -]?time code|user ?(?:name|id)s?|access (?:key|code|link|details?)s?|(?:give|gave|given|giving|grant(?:ed|ing)?|share[ds]?|sharing|send|sent) .{0,30}\baccess|pin (?:code|number)|remote desktop|any ?desk|team ?viewer|invite (?:link|code))\b/i

/** About signing in or giving access. A password that is a plain word cannot be told from any other, so such a piece is left out whole. */
export const aboutAccess = (text: string): boolean => ACCESS.test(text)
