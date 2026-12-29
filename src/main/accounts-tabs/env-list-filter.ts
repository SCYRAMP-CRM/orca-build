// What the list of a codebase's environment variables may show without a press on Show. The owner asked for the original page:
// plain settings such as PORT or NODE_ENV or a public address are listed at once, only to the owner. This is the stricter second
// filter on top of the shared allowlist: when there is any doubt the value stays hidden behind Show.

/** Words that make a name suspect wherever they sit in it. */
const SECRET_NAME =
  /PW|PWD|PSW|PSWD|PSS|P4SS|PASS|SECRET|KEY|TOKEN|BEARER|AUTH|CRED|WEBHOOK|DSN|SIGN|SIG|PRIVATE|SALT|PIN|CODE|LOGIN|HASH|SEED|RECOVERY|MNEMONIC|CVV|ROOT|ADMIN|TOTP|OTP/i

/** Shapes of keys and tokens, publishable ones included. */
const KEY_SHAPES: readonly RegExp[] = [
  /\b(?:pk|sk|rk|whsec)_(?:live|test)?_?[A-Za-z0-9]{8,}/i,
  /\b(?:gh[pousr]_|github_pat_|glpat-|xox[abprs]-|npm_|sbp_|AIza|AKIA|ASIA|SG\.|dop_v1_)[A-Za-z0-9_.-]{8,}/,
  /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}/,
  /-----BEGIN [A-Z ]+-----/,
  /\b[0-9a-f]{32,}\b/i
]

/** Random-looking: 16 or more characters without spaces, letters and digits mixed (a web address does not count), or a base32 run such as an authenticator seed. */
const looksRandom = (value: string): boolean =>
  !/\s/.test(value) &&
  ((value.length >= 16 &&
    /[A-Za-z]/.test(value) &&
    /[0-9]/.test(value) &&
    !/^[a-z]+:\/\//i.test(value)) ||
    /^[A-Z2-7]{16,}$/.test(value))

function addressProblem(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.username !== '' || url.password !== '' || url.hash.length > 8) {
    return true
  }
  if (url.pathname.split('/').some((piece) => piece.length >= 20)) {
    return true
  }
  for (const [, queryValue] of url.searchParams) {
    if (queryValue.length >= 12) {
      return true
    }
  }
  return false
}

/** True when the value may be listed in plain; false means: hide it behind Show. */
export function mayListValue(name: string, value: string): boolean {
  if (SECRET_NAME.test(name)) {
    return false
  }
  if (
    KEY_SHAPES.some((shape) => shape.test(value)) ||
    looksRandom(value) ||
    addressProblem(value)
  ) {
    return false
  }
  return true
}
