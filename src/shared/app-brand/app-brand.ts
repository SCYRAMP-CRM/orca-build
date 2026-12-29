// Why: this is the one place that says what this app is called on a screen. The source still says "Orca" in thousands of
// texts (the original project's name); every text that reaches a person goes through brandText(), which puts this app's name
// in. A clone of the same source (the Company apps) keeps its own name by keeping its own app-brand.json (name "Orca").
// What stays on purpose is the two lists below; the check script prints every remaining "Orca" with its reason.
import brand from './app-brand.json'

/** The name of the original project, as it is written in the source texts. */
export const SOURCE_APP_NAME = 'Orca'

/** The name of this app on a screen: "Bhole AI". */
export const APP_NAME: string = brand.name
/** The owner's two apps: "Bhole AI Dev", "Bhole AI Build". */
export const APP_DEV_NAME: string = brand.dev
export const APP_BUILD_NAME: string = brand.build

type Protected = { phrase: string; reason: string }

/** Words after "Orca" that make it a different name, not this app: kept as they are. Longest first. */
export const PROTECTED_AFTER: readonly Protected[] = [
  { phrase: 'Dev Company', reason: 'Company app (Orca Company Dev / Build are not renamed)' },
  { phrase: 'Build Company', reason: 'Company app (Orca Company Dev / Build are not renamed)' },
  { phrase: 'Company', reason: 'Company app (Orca Company Dev / Build are not renamed)' },
  { phrase: 'Bots', reason: "the bots' own name (Orca Bot, Lead Bot)" },
  { phrase: 'Bot', reason: "the bots' own name (Orca Bot, Lead Bot)" },
  { phrase: 'Cloud', reason: "the original project's online service, not this app" },
  { phrase: 'Relay', reason: "the original project's relay service, not this app" },
  { phrase: 'accounts', reason: "an account of the original project's service" },
  { phrase: 'account', reason: "an account of the original project's service" },
  { phrase: 'CLI', reason: 'names the `orca` command line program (command names stay)' }
]
/** Words before "Orca" that make it a different name: the voice wake word. */
export const PROTECTED_BEFORE: readonly Protected[] = [
  { phrase: 'Hey', reason: 'voice wake word "Hey Orca"' }
]

export type OrcaOccurrence = {
  index: number
  /** Undefined when the word is this app's name and gets replaced; otherwise why it stays. */
  keepReason: string | undefined
}

const isWordChar = (char: string): boolean => /\w/.test(char)

/** Finds each "Orca" and decides: replaced, or kept with a reason. */
export function classifyOrca(text: string): OrcaOccurrence[] {
  const found: OrcaOccurrence[] = []
  for (const match of text.matchAll(/Orca/g)) {
    const index = match.index ?? 0
    const before = text.slice(0, index)
    const after = text.slice(index + SOURCE_APP_NAME.length)
    const prev = before.at(-1) ?? ''
    const next = after[0] ?? ''
    let keepReason: string | undefined
    // The bot's mention name: "@Orca".
    if (prev === '@') {
      keepReason = "the @Orca mention (the bot's own name)"
    } else if (
      // A name in code or a path: file, folder, package, address, identifier (OrcaProfiles, orca/, /Orca, Orca.exe, Orca_x,
      // Orca-Preview-1.apk). A hyphen before, or before a lowercase word ("Orca-managed", "non-Orca"), is ordinary prose.
      (prev !== '' && /[\w/\\.$]/.test(prev)) ||
      (next !== '' && /[\w/\\@_$]/.test(next)) ||
      /^-[A-Z0-9]/.test(after) ||
      /^\.\w/.test(after)
    ) {
      keepReason = 'part of a name, path, address or code word (these stay)'
    }
    keepReason ??= PROTECTED_BEFORE.find((entry) => before.endsWith(`${entry.phrase} `))?.reason
    keepReason ??= PROTECTED_AFTER.find(
      (entry) => after.startsWith(` ${entry.phrase}`) && !isWordChar(after[entry.phrase.length + 1] ?? '')
    )?.reason
    found.push({ index, keepReason })
  }
  return found
}

/**
 * Puts this app's name where a text says "Orca". Case-sensitive on purpose: `orca` (the command, folder and package names)
 * is never touched. A text without the word comes back as the same string.
 */
// The name written in capitals ("ORCA", the big word on the start screen). Not ticket keys like ORCA-20, not code words.
const CAPITAL_ORCA = /(?<![\w/\\.@$-])ORCA(?![\w@_$/\\]|-\d|\.\w)/g

export function brandText(text: string, appName: string = APP_NAME): string {
  if (appName === SOURCE_APP_NAME) {
    return text
  }
  const capitalsDone = text.includes('ORCA')
    ? text.replace(CAPITAL_ORCA, appName.toUpperCase())
    : text
  return brandMixedCase(capitalsDone, appName)
}

function brandMixedCase(text: string, appName: string): string {
  if (!text.includes(SOURCE_APP_NAME)) {
    return text
  }
  let result = ''
  let cursor = 0
  for (const { index, keepReason } of classifyOrca(text)) {
    if (keepReason) {
      continue
    }
    result += text.slice(cursor, index) + appName
    cursor = index + SOURCE_APP_NAME.length
  }
  return result + text.slice(cursor)
}

/** The "Orca" words of an already branded text that stayed, each with the reason; used by the check script. */
export function remainingOrca(brandedText: string): { context: string; reason: string }[] {
  const mixed = classifyOrca(brandedText).map(({ index, keepReason }) => ({
    context: brandedText.slice(Math.max(0, index - 24), index + 32),
    reason: keepReason ?? 'NOT RENAMED: the brand name is the source name (check app-brand.json)'
  }))
  const capitals = [...brandedText.matchAll(/ORCA/g)].map((match) => {
    const index = match.index ?? 0
    const around = brandedText.slice(Math.max(0, index - 1), index + 6)
    return {
      context: brandedText.slice(Math.max(0, index - 24), index + 32),
      reason: /^.?ORCA-\d|\wORCA|ORCA\w/.test(around)
        ? 'ticket key or code word in capitals (these stay)'
        : 'NOT RENAMED: the name in capitals'
    }
  })
  return [...mixed, ...capitals]
}

// ── Which app is running: Dev or Build ────────────────────────────────────────────────────────────────────────────────
// Why: "Bhole AI" is right in running text, but the places that name the app itself (top-left name, tab title, sign-in line,
// the "could not connect" page, the installed web app) show the full name of the running app. The page learns it from the
// server that served it: a <meta name="orca-app-flavor"> in the page (the Build server from ORCA_APP_FLAVOR, which the launcher
// sets for its target; the Dev connector always says dev). Unknown, as on the laptop package, means the plain name.
export type AppFlavor = 'dev' | 'build'
export const APP_FLAVOR_META_NAME = 'orca-app-flavor'
export const APP_FLAVOR_ENV_NAME = 'ORCA_APP_FLAVOR'

export function parseAppFlavor(value: unknown): AppFlavor | null {
  return value === 'dev' || value === 'build' ? value : null
}

/** "Bhole AI Dev", "Bhole AI Build", or plain "Bhole AI" when the flavor is unknown. */
export function appNameForFlavor(flavor: AppFlavor | null): string {
  return flavor === 'dev' ? APP_DEV_NAME : flavor === 'build' ? APP_BUILD_NAME : APP_NAME
}

let runningName = APP_NAME

/** The full name of the app that is running now; plain APP_NAME until the page has read its flavor. */
export function getRunningAppName(): string {
  return runningName
}

export function setRunningAppFlavor(flavor: AppFlavor | null): void {
  runningName = appNameForFlavor(flavor)
}

/** Reads the flavor the serving host put in the page, and remembers it. Call once, first thing, in the web client. */
export function readRunningAppFlavorFromPage(doc: Pick<Document, 'querySelector'>): AppFlavor | null {
  const content = doc.querySelector(`meta[name="${APP_FLAVOR_META_NAME}"]`)?.getAttribute('content')
  const flavor = parseAppFlavor(content)
  setRunningAppFlavor(flavor)
  return flavor
}

/** Translation option: the text comes back without the app name put in, so the caller can brand it with getRunningAppName(). */
export const UNBRANDED_TEXT = { postProcess: [] as string[] }

/** A translated text that names the app itself, with the full name of the running app. */
export function runningNameText(unbrandedText: string): string {
  return brandText(unbrandedText, getRunningAppName())
}
