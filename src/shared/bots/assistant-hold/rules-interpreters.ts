// Shells and interpreters: what they are told to run is read as well. `bash -c "..."`, a script file,
// a here-document, `npm run name`: each is looked into, one level deep.
import { normalizePath } from './paths'
import { cmdLine } from './command-args'
import { actScriptHold } from './full-access-acts'
import { isCodeScript, isShellScript, scanScriptText } from './scripts'
import type { Segment, Word } from './shell-parse'
import { type Hold, type HoldContext, MAX_SCRIPT_BYTES, hold } from './types'

export type Analyzer = (text: string, context: HoldContext) => Hold | null

const SHELLS = new Set([
  'bash',
  'sh',
  'zsh',
  'dash',
  'ksh',
  'fish',
  'cmd',
  'powershell',
  'pwsh',
  'wsl'
])
const INTERPRETERS = new Set([
  'node',
  'nodejs',
  'bun',
  'deno',
  'tsx',
  'ts-node',
  'python',
  'python3',
  'py',
  'pythonw',
  'ruby',
  'perl',
  'php',
  'lua',
  'rscript'
])
const PACKAGE_RUN = new Set(['npm', 'pnpm', 'yarn', 'bun'])
const PS_WITH_VALUE =
  /^-(executionpolicy|ep|windowstyle|w|inputformat|outputformat|version|configurationname|workingdirectory|wd|custompipename|settingsfile)$/i
const INLINE_FLAG = /^(-c|-e|--eval|-p|-command|-r|\/c|\/k|-lc|-ic|-ec)$/i

function readScript(path: string, context: HoldContext, label: string): { text: string } | Hold {
  const full = normalizePath(path, context.cwd)
  let text: string | null = null
  try {
    text = context.readText(full)
  } catch {
    text = null
  }
  if (text === null) {
    return hold('unknown', `Run ${label}, a script Orca cannot read`)
  }
  if (text.length > MAX_SCRIPT_BYTES) {
    return hold('unknown', `Run ${label}, a script larger than 256 KB`)
  }
  return { text }
}

function scanText(
  text: string,
  label: string,
  path: string,
  context: HoldContext,
  analyze: Analyzer
): Hold | null {
  const inner: HoldContext = {
    ...context,
    depth: context.depth + 1,
    inScript: true,
    ...(context.fullAccess
      ? {
          scriptDir: normalizePath(path, context.cwd).replace(/\/[^/]*$/, ''),
          powershell: /\.ps1$/i.test(path)
        }
      : {})
  }
  if (isShellScript(path) || (!isCodeScript(path) && /^#!.*\b(ba|z|da|k)?sh\b/.test(text))) {
    return analyze(text, inner)
  }
  const scan = scanScriptText(text, label, context.fullAccess)
  if (context.fullAccess) {
    const found = actScriptHold(text, label, context)
    if (found) {
      return found
    }
  }
  if (scan.hold) {
    return scan.hold
  }
  for (const command of scan.commands) {
    const found = analyze(command, inner)
    if (found) {
      return hold(found.kind, `${label} runs: ${found.say}`)
    }
  }
  return null
}

export function interpreterHold(
  name: string,
  args: readonly Word[],
  segment: Segment,
  context: HoldContext,
  analyze: Analyzer
): Hold | null {
  const texts = args.map((a) => a.text)
  const next: HoldContext = { ...context, depth: context.depth + 1 }
  // A script started by its own path: ./x.sh, .\x.ps1, C:\tools\run.bat
  const first = segment.words.find((w) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(w.text))
  if (
    first &&
    /[\\/]/.test(first.text) &&
    (isShellScript(first.text) || isCodeScript(first.text)) &&
    !SHELLS.has(name) &&
    !INTERPRETERS.has(name)
  ) {
    return runScript(first.text, first.text, context, analyze)
  }
  if (name === 'source' || name === '.') {
    return texts[0] ? runScript(texts[0], texts[0], context, analyze) : null
  }
  if (PACKAGE_RUN.has(name)) {
    return packageScriptHold(name, texts, context, analyze)
  }
  if (!SHELLS.has(name) && !INTERPRETERS.has(name)) {
    return null
  }
  if (name === 'wsl' || (SHELLS.has(name) && (name === 'powershell' || name === 'pwsh'))) {
    const file = texts.findIndex((t) => /^-file$/i.test(t))
    if (file !== -1 && texts[file + 1]) {
      return runScript(texts[file + 1]!, texts[file + 1]!, context, analyze)
    }
  }
  const inline = texts.findIndex((t) => INLINE_FLAG.test(t))
  if (inline !== -1) {
    const rest = texts.slice(inline + 1)
    const code = name === 'cmd' && context.fullAccess ? cmdLine(rest) : rest.join(' ')
    if (SHELLS.has(name)) {
      return code ? analyze(code, next) : null
    }
    const scan = scanScriptText(code, `${name} -e`, context.fullAccess)
    if (context.fullAccess) {
      const found = actScriptHold(code, `${name} -e`, context)
      if (found) {
        return found
      }
    }
    if (scan.hold) {
      return scan.hold
    }
    for (const command of scan.commands) {
      const found = analyze(command, { ...next, inScript: true })
      if (found) {
        return found
      }
    }
    return null
  }
  if (segment.heredoc !== null && segment.heredoc.length > 0) {
    return scanText(
      segment.heredoc,
      `${name} (given on the next lines)`,
      SHELLS.has(name) ? 'x.sh' : 'x.js',
      context,
      analyze
    )
  }
  let scriptWord: string | undefined
  for (let i = 0; i < texts.length; i += 1) {
    const t = texts[i]!
    if (name === 'powershell' || name === 'pwsh') {
      if (PS_WITH_VALUE.test(t)) {
        i += 1
        continue
      }
      if (t.startsWith('-')) {
        continue
      }
    } else if (
      t === '-m' ||
      t === '-r' ||
      t === '--require' ||
      t === '--import' ||
      t === '--loader'
    ) {
      i += 1
      continue
    } else if (t.startsWith('-') || t.startsWith('/')) {
      if (name === 'cmd') {
        continue
      }
      if (t.startsWith('/')) {
        scriptWord = t
        break
      }
      continue
    }
    scriptWord = t
    break
  }
  if (!scriptWord) {
    // Fed text through a pipe: its words are not in the line.
    return segment.afterPipe &&
      (SHELLS.has(name) || ['python', 'python3', 'py', 'node'].includes(name))
      ? hold('unknown', `Pipe text into ${name}, which Orca cannot read`)
      : null
  }
  if (INTERPRETERS.has(name) && texts.includes('-m')) {
    return /^(smtpd|smtplib|ftplib)$/.test(texts[texts.indexOf('-m') + 1] ?? '')
      ? hold('person', 'Run a mail server module')
      : null
  }
  if (name === 'cmd' && !/\.(bat|cmd)$/i.test(scriptWord)) {
    return null
  }
  return runScript(scriptWord, scriptWord, context, analyze)
}

function runScript(
  path: string,
  label: string,
  context: HoldContext,
  analyze: Analyzer
): Hold | null {
  // Full access follows a script into the scripts it starts, as deep as the reader goes.
  if (context.inScript && !context.fullAccess) {
    return hold('unknown', `A script starts another script (${label}), which Orca does not follow`)
  }
  const read = readScript(path, context, label)
  if ('kind' in read) {
    return read
  }
  return scanText(read.text, label, path, context, analyze)
}

function packageScriptHold(
  name: string,
  texts: readonly string[],
  context: HoldContext,
  analyze: Analyzer
): Hold | null {
  const plain = texts.filter((t) => !t.startsWith('-'))
  const sub = plain[0] ?? ''
  const direct =
    /^(test|start|stop|restart|build|dev|lint|check|format|typecheck|pretest|posttest)$/
  let script: string | undefined
  if (/^(run|run-script)$/.test(sub)) {
    script = plain[1]
  } else if (
    direct.test(sub) &&
    (name === 'npm' ? /^(test|start|stop|restart)$/.test(sub) : true)
  ) {
    script = sub
  } else if (
    name !== 'npm' &&
    name !== 'bun' &&
    sub &&
    !/^(install|i|add|remove|rm|uninstall|update|up|upgrade|publish|exec|dlx|x|link|unlink|pack|audit|outdated|list|ls|view|info|init|create|config|cache|store|prune|rebuild|dedupe|login|logout|whoami|version|help|node|set-script|import|why|licenses|self-update|patch|unplug|workspace|workspaces|install-test|ci|cit|t|tst|test|dist-tag|access|owner|deprecate|unpublish|token|team|org|ping|doctor|explain|fund|search|star|stars|sbom|diff|query|repo|root|prefix|bin|bugs|docs|edit|pkg|completion|hook|shrinkwrap|stage|find-dupes)$/.test(
      sub
    )
  ) {
    script = sub
  }
  if (!script) {
    return null
  }
  const file = readScript('package.json', context, 'package.json')
  if ('kind' in file) {
    return hold('unknown', `Run the ${name} script ${script}, whose package.json Orca cannot read`)
  }
  let scripts: Record<string, unknown> = {}
  try {
    const parsed: unknown = JSON.parse(file.text)
    scripts =
      typeof parsed === 'object' &&
      parsed !== null &&
      'scripts' in parsed &&
      typeof parsed.scripts === 'object' &&
      parsed.scripts !== null
        ? Object.fromEntries(Object.entries(parsed.scripts))
        : {}
  } catch {
    return hold('unknown', 'Run an npm script from a package.json that Orca cannot read')
  }
  for (const key of [`pre${script}`, script, `post${script}`]) {
    const body = scripts[key]
    if (typeof body === 'string') {
      const found = analyze(body, { ...context, depth: context.depth + 1 })
      if (found) {
        return hold(found.kind, `The ${name} script ${key} runs: ${found.say}`)
      }
    }
  }
  return null
}
