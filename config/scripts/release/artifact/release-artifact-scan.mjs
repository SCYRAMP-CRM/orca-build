// The orca-build repository is public: nothing is published until this finds no secrets, user data or private names.
import { readFile } from 'node:fs/promises'
import { homedir, hostname, userInfo } from 'node:os'

const FORBIDDEN_NAME =
  /(^|\/)(\.env(\.[^/]*)?|\.npmrc|\.netrc|auth\.json|\.?credentials\.json|cookies|login data|id_rsa|id_ed25519|\.git(\/.*)?|[^/]*\.(pem|key|pfx|p12|sqlite3?|db|log|jsonl))$/i
// Source trees hold logs and data fixtures on purpose; only files that are credentials by name are refused there.
const FORBIDDEN_SOURCE_NAME =
  /(^|\/)(\.env|\.env\.local|\.netrc|auth\.json|\.credentials\.json|login data|id_rsa|id_ed25519|[^/]*\.(pfx|p12))$/i

const SECRET_RULES = [
  ['private key', /-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----(\\n|\r|\n)+[A-Za-z0-9+/]{40}/g],
  ['GitHub token', /\b(ghp|gho|ghs|ghu|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{70,}/g],
  ['Anthropic key', /\bsk-ant-(api|oat|ort)\d\d-[A-Za-z0-9_-]{60,}/g],
  ['OpenAI key', /\bsk-(proj|svcacct)-[A-Za-z0-9_-]{60,}/g],
  ['AWS key', /\bAKIA[0-9A-Z]{16}\b/g],
  ['Slack token', /\bxox[baprs]-\d{8,}-[A-Za-z0-9-]{10,}/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['signed token', /\beyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]{30,}/g],
  ['database URL with password', /\bpostgres(ql)?:\/\/[^\s:/"'`$<{]+:[^\s@"'`$<{]{6,}@[a-z0-9.-]+\.[a-z]{2,}/gi]
]

/** A refusal the owner may be shown as is: it names rules and paths, never the matched value. */
export class ReleaseRefused extends Error {
  constructor(message, details = []) {
    super(message)
    this.details = details
  }
}

/** "3 findings: rule in path, ..." for the screen, with the full list kept in the service log. */
export function describeFindings(findings, limit = 4) {
  const shown = findings.slice(0, limit).map((f) => `${f.rule} in ${f.path}`)
  const more = findings.length > limit ? `, and ${findings.length - limit} more` : ''
  return `${findings.length} private-data findings: ${shown.join('; ')}${more}`
}

/** Names that identify this computer and its user; more (owner emails, tailnet name) come from a local file. */
export function localPrivateNames(extra = []) {
  const home = homedir()
  const names = [userInfo().username, hostname(), home, home.replaceAll('\\', '/'), ...extra]
  return [...new Set(names.map((name) => name.trim().toLowerCase()).filter((name) => name.length >= 5))]
}

export async function scanFiles(files, privateNames, { source = false } = {}) {
  const findings = []
  for (const file of files) {
    if ((source ? FORBIDDEN_SOURCE_NAME : FORBIDDEN_NAME).test(file.path)) {
      findings.push({ path: file.path, rule: 'file type that must never ship' })
    }
    // latin1 keeps one character per byte, so text inside binaries is searched too.
    const text = (file.read ? await file.read() : await readFile(file.source)).toString('latin1')
    for (const [rule, pattern] of SECRET_RULES) {
      pattern.lastIndex = 0
      const match = pattern.exec(text)
      if (match) {
        // Never print the value itself: this output is kept in logs.
        findings.push({ path: file.path, rule, offset: match.index })
      }
    }
    const lower = text.toLowerCase()
    for (const [number, name] of privateNames.entries()) {
      const offset = lower.indexOf(name)
      if (offset !== -1) {
        findings.push({ path: file.path, rule: `private name #${number + 1}`, offset })
      }
    }
  }
  return findings
}
