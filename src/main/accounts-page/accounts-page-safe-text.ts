// Free text and links in these records are typed by people, so a secret can end up in one.
// Anything that looks like one stays on the host; the page only learns that something was hidden.

const SECRET_SHAPES: readonly RegExp[] = [
  /\b(pass(word|wd|code|phrase)?|pwd|secret|token|bearer|api[-_ ]?key|access[-_ ]?key|private[-_ ]?key|credential|otp|pin)s?\b\s*(is|are|was)?\s*[:=]/i,
  /\b(pass(word|wd|code|phrase)?|pwd|secret|token|api[-_ ]?key|pin)\s+(is|are|was)\s+\S*[\d!@#$%^&*]/i,
  /\b(postgres(ql)?|mysql|mariadb|mongodb(\+srv)?|rediss?|amqps?|mssql):\/\//i,
  /[a-z][a-z0-9+.-]*:\/\/[^\s/@:]+:[^\s/@]+@/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(gh[pousr]_|github_pat_|sk[-_]|sbp_|npm_|glpat-|xox[abprs]-|AIza)[A-Za-z0-9_-]{16,}/,
  /\b(AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./,
  /(?<![\w/.-])[A-Za-z0-9+_-]{40,}={0,2}(?![\w/.-])/
]

const SECRET_QUERY_NAME = /(token|auth|key|secret|password|passwd|pwd|sig|signature|code)$/i

export function looksLikeSecret(text: string): boolean {
  return SECRET_SHAPES.some((shape) => shape.test(text))
}

export function plainText(value: unknown, max = 500): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null
}

/** A short field such as a name or phone: dropped outright when it looks like a secret. */
export function safeField(value: unknown, max = 500): string | null {
  const text = plainText(value, max)
  return text && !looksLikeSecret(text) ? text : null
}

export function safeNote(value: unknown, markedHidden = false): [string | null, boolean] {
  if (markedHidden) {
    return [null, true]
  }
  const text = plainText(value, 2000)
  if (!text) {
    return [null, false]
  }
  // A note that only mentions a password may be one, so it is withheld as well.
  const hidden =
    looksLikeSecret(text) || /\b(password|passcode|pwd|pin|otp|secret|token)\b/i.test(text)
  return hidden ? [null, true] : [text, false]
}

export function safeLink(value: unknown, markedHidden = false): [string | null, boolean] {
  if (markedHidden) {
    return [null, true]
  }
  const text = plainText(value, 2000)
  if (!text) {
    return [null, false]
  }
  if (text.length > 500 || looksLikeSecret(text)) {
    return [null, true]
  }
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    return [text, false]
  }
  try {
    const url = new URL(text)
    const carriesLogin = url.password || (url.username && url.protocol.startsWith('http'))
    const carriesKey = [...url.searchParams.keys()].some((name) => SECRET_QUERY_NAME.test(name))
    return carriesLogin || carriesKey || url.hash.includes('token') ? [null, true] : [text, false]
  } catch {
    return [null, true]
  }
}
