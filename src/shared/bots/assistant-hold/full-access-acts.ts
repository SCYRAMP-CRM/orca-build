// Full access only: the steps that still wait for the owner and that the word-by-word rules do not
// see: methods that delete, send or stop, commands handed over as text, publish and update scripts,
// reading out secrets and changing permission settings.
import { insideOwnFolder, isUnresolved, livePlaceOf } from './paths'
import { commandName, type Segment } from './shell-parse'
import { stripPrefixes } from './prefixes'
import { isCodeScript, isShellScript } from './scripts'
import { type Hold, type HoldContext, hold } from './types'

type Analyzer = (text: string, context: HoldContext) => Hold | null

const LITERALS = /'([^'\n]*)'|"([^"\n]*)"/g
const literalsOf = (text: string): string[] =>
  [...text.matchAll(LITERALS)].map((m) => m[1] ?? m[2] ?? '')
const ABSOLUTE = /^([a-zA-Z]:[\\/]|\/[a-z]\/|\\\\)/
const LOCAL_URL = /^(https?|wss?):\/\/(127\.\d+\.\d+\.\d+|localhost|\[::1\]|0\.0\.0\.0)([:/]|$)/i
/** The text with what quotes hold blanked, so a word in a string is not taken for a call. */
const masked = (text: string): string =>
  text.replace(LITERALS, (all) => `${all[0]}${'_'.repeat(all.length - 2)}${all[0]}`)

const SECRET_FILE =
  /(^|[\\/])(\.env(\.(local|production|prod|secret))?|\.netrc|\.git-credentials|id_(rsa|ed25519|ecdsa)|\.?credentials(\.json)?|auth\.json|secrets?\.(json|ya?ml|env|txt)|[\w.-]*\.(pem|pfx|p12)|[\w.-]+\.key|lane\.key|orca-runtime\.json|orca-e2ee-keypair\.json|orca-devices\.json|local-entry[\\/]sessions\.json)$/i

/** A package registry token lives in the person's own folder; a repository's `.npmrc` is settings. */
const HOME_TOKEN_FILE =
  /(^~|[\\/]Users[\\/][^\\/]+|\$HOME|\$env:USERPROFILE|%USERPROFILE%)[\\/]\.(npmrc|pypirc)$/i

export function secretFileHold(path: string, context: HoldContext): Hold | null {
  return (SECRET_FILE.test(path) || HOME_TOKEN_FILE.test(path)) && !insideOwnFolder(path, context)
    ? hold('live', `Read out secrets from ${path}`)
    : null
}

/** Claude's and the repository's permission files. */
export const PERMISSION_FILE = /(^|[\\/])\.claude[\\/](settings(\.local)?\.json|approvals\.yml)$/i

const SHOWS = new Set(
  'cat type get-content gc head tail more less grep egrep rg select-string sls findstr strings xxd od base64 bat sed awk'.split(
    ' '
  )
)
const PUBLISH_SCRIPT =
  /(^|[\\/])(publish|deploy)([-_.][\w-]+)*\.(mjs|cjs|js|ts|ps1|sh|py|bat|cmd)$/i
const RUNNERS = new Set(
  'node bun deno tsx python python3 py bash sh powershell pwsh cmd'.split(' ')
)

/** What a single command does beyond the ordinary rules. */
export function actSegmentHold(
  segment: Segment,
  context: HoldContext,
  analyze: Analyzer
): Hold | null {
  const { words } = stripPrefixes(segment.words)
  if (words.length === 0) {
    return null
  }
  const name = commandName(words[0]!.text)
  const texts = words.slice(1).map((w) => w.text)
  if (name === 'wsl' && context.depth < 5) {
    const line = texts.filter((t, i) => !(t.startsWith('-') && i === 0) && t !== '--').join(' ')
    return analyze(line, { ...context, depth: context.depth + 1, powershell: false })
  }
  if (SHOWS.has(name)) {
    for (const text of texts) {
      const found = secretFileHold(text, context)
      if (found) {
        return found
      }
    }
  }
  if (
    (name === 'gh' && texts[0] === 'auth' && texts[1] === 'token') ||
    (name === 'git' && texts[0] === 'credential') ||
    (name === 'cmdkey' && /^\/list/i.test(texts[0] ?? '')) ||
    (/^(echo|printenv|write-output|write-host)$/.test(name) &&
      texts.some((t) =>
        name === 'printenv'
          ? /(TOKEN|SECRET|PASSWORD|API_?KEY)/i.test(t)
          : /\$(env:|\{)?\w*(TOKEN|SECRET|PASSWORD|API_?KEY)/i.test(t)
      ))
  ) {
    return hold('live', `Read out secrets (${name} ${texts.slice(0, 2).join(' ')})`)
  }
  if (segment.redirects.some((r) => r.op.startsWith('>') && PERMISSION_FILE.test(r.target.text))) {
    return hold('live', 'Change permission settings')
  }
  if (
    /^(set-content|sc|add-content|ac|out-file|tee|copy-item|cp|copy|move-item|mv|new-item|sed)$/.test(
      name
    ) &&
    texts.some((t) => PERMISSION_FILE.test(t))
  ) {
    return hold('live', 'Change permission settings')
  }
  if (
    /^(claude|codex)$/.test(name) &&
    texts.some((t) => /dangerously|bypassPermissions|--yolo|--full-auto/i.test(t))
  ) {
    return hold('live', `Start ${name} with its permission checks off`)
  }
  if (name === 'orca') {
    const verb = texts
      .filter((t) => !t.startsWith('-'))
      .slice(0, 2)
      .join(' ')
    if (
      /^artifacts (publish|update|share|delete)|^skills (share|publish)|^(settings|config|account)\b|answer|approv/.test(
        verb
      )
    ) {
      return hold('live', `Run orca ${verb}`)
    }
  }
  const script = [words[0]!.text, ...(RUNNERS.has(name) ? texts : [])].find(
    (t) => isShellScript(t) || isCodeScript(t)
  )
  if (script && PUBLISH_SCRIPT.test(script)) {
    return hold('public', `Run the publishing script ${script}`)
  }
  if (script && !isUnresolved(script) && livePlaceOf(script, context) !== null) {
    return hold('live', `Run ${script}, which is in a live place`)
  }
  if (
    /^(npm|pnpm|yarn|bun)$/.test(name) &&
    texts.some((t) => /^(publish|deploy)([:_-]|$)|[:_-](publish|deploy)$/i.test(t))
  ) {
    return hold('public', `Run a publishing script (${name} ${texts.slice(0, 3).join(' ')})`)
  }
  return null
}

const ownOnly = (literals: string[], context: HoldContext): boolean => {
  const paths = literals.filter((l) => ABSOLUTE.test(l))
  return paths.length > 0 && paths.every((p) => insideOwnFolder(p, context))
}

/** What a whole text does through methods, or by handing a command over as a string. */
export function actTextHold(
  text: string,
  context: HoldContext,
  analyze: Analyzer,
  powershell: boolean,
  written: string
): Hold | null {
  const inner = { ...context, depth: context.depth + 1 }
  const lines = text.split(/\n|;/)
  for (const line of lines) {
    const bare = masked(line)
    const literals = literalsOf(line)
    if (powershell) {
      if (
        /(\.|::)Delete\s*\(|(foreach-object|%)\s+(-membername\s+)?Delete\b/i.test(bare) ||
        /\.ForEach\(\s*['"]Delete['"]/i.test(line)
      ) {
        if (!ownOnly(literals, context)) {
          return hold('delete', `Delete through a method (${line.trim()})`)
        }
      }
      if (/\.Kill\s*\(|(foreach-object|%)\s+(-membername\s+)?Kill\b/i.test(bare)) {
        if (!context.startedHere) {
          return hold('live', `Stop a process (${line.trim()})`)
        }
      }
      if (
        /\.(Send|SendAsync|SendMailAsync|UploadString|UploadData|UploadFile|UploadValues|PostAsync|PutAsync|PatchAsync|DeleteAsync)\s*\(/i.test(
          bare
        )
      ) {
        const urls = literalsOf(text).filter((l) => /^[a-z]+:\/\//i.test(l))
        if (urls.length === 0 || !urls.every((u) => LOCAL_URL.test(u))) {
          return hold('person', `Send data out (${line.trim()})`)
        }
      }
      if (/\bGet-Service\b/i.test(text) && /\.(Stop|Start|Pause)\s*\(/i.test(bare)) {
        return hold('live', `Change a service (${line.trim()})`)
      }
      if (
        /SetEnvironmentVariable\s*\(/i.test(bare) &&
        literals.some((l) => /^(machine|user)$/i.test(l))
      ) {
        return hold('live', 'Change this computer’s environment variables')
      }
    }
    // A command handed over as text: what follows the call that runs it is read as one.
    const call =
      /Process\]::Start\s*\(|::Create\s*\(|\.Create\s*\(|\.Run\s*\(|InvokeScript\s*\(|CommandLine\s*=|^\s*(iex|invoke-expression|eval)\b/i.exec(
        bare
      )
    const piped = /\|\s*(iex|invoke-expression|(powershell|pwsh|bash|sh)(\.exe)?\s+-(\s|$))/i.test(
      bare
    )
    const handed = piped ? literals : call ? literalsOf(line.slice(call.index)) : []
    if (handed.length > 0 && context.depth < 5) {
      const command = call && /Process\]::Start/i.test(call[0]) ? handed.join(' ') : handed[0]!
      const found = analyze(command, inner)
      if (found) {
        return found
      }
    }
  }
  const encoded = [
    /\b(?:powershell|pwsh)(?:\.exe)?\b[^\n;|]*?\s-(?:e|ec|en[a-z]*)\s+['"]?([A-Za-z0-9+/=]{8,})/i.exec(
      written
    ),
    /\b(?:iex|invoke-expression)\b[^\n]*FromBase64String\(\s*['"]([A-Za-z0-9+/=]{8,})/i.exec(
      written
    )
  ].find(Boolean)
  if (encoded && context.depth < 5) {
    const found = analyze(Buffer.from(encoded[1]!, 'base64').toString('utf16le'), inner)
    if (found) {
      return found
    }
  }
  const splatted = /@\{[^}]*\bMethod\s*=\s*['"](post|put|patch|delete)['"][^}]*\}/i.exec(written)
  if (splatted && /\b(invoke-restmethod|irm|invoke-webrequest|iwr)\b/i.test(masked(text))) {
    const urls = literalsOf(splatted[0]).filter((l) => /^[a-z]+:\/\//i.test(l))
    if (urls.length === 0 || !urls.every((u) => LOCAL_URL.test(u))) {
      return hold('person', `Send data to ${urls[0] ?? 'a web address that Orca cannot see'}`)
    }
  }
  return null
}

const DELETE_WITH_PATH =
  /\b(?:rmSync|rm|unlinkSync|unlink|rmdirSync|rmdir|rmtree|remove|removedirs|rimraf|Remove-Item)\b[^\n;]{0,80}?["'`](([a-zA-Z]:[\\/]|\/[a-z]\/|\\\\)[^"'`\n]*)["'`]/g
const MAIL_OR_SERVICE =
  /\b(smtplib|nodemailer|sendgrid|mailgun|twilio|\.sendMail\(|Send-MailMessage|@slack\/|octokit\b[^\n]*\.(create|merge|delete))/
const SENDS_TO =
  /\b(?:fetch|requests\.(?:post|put|patch|delete)|httpx\.(?:post|put|patch|delete)|axios\.(?:post|put|patch|delete))\s*\(\s*["'`](https?:\/\/[^"'`\s]+)["'`][^\n]{0,120}?(?:method\s*:\s*["'`](?:post|put|patch|delete)|data\s*=|json\s*=|body)/gi

/** A code script (Node, Python ...): only what it plainly names still waits. A delete of a path the
 *  script computes is the script's own business, as any program it starts is. */
export function actScriptHold(text: string, name: string, context: HoldContext): Hold | null {
  for (const match of text.matchAll(DELETE_WITH_PATH)) {
    const path = match[1]!.replaceAll('\\\\', '\\')
    if (!insideOwnFolder(path, context)) {
      return hold('delete', `Run ${name}: it deletes ${path}`)
    }
  }
  if (MAIL_OR_SERVICE.test(text)) {
    return hold('person', `Run ${name}: it sends messages`)
  }
  for (const match of text.matchAll(SENDS_TO)) {
    if (!LOCAL_URL.test(match[1]!)) {
      return hold('person', `Run ${name}: it sends data to ${match[1]}`)
    }
  }
  return null
}
