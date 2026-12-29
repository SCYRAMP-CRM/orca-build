// The check for the rename (item 381): every "Orca" a person can still read is listed with the reason it stays.
//  1. Translated texts (all 11 catalogs + the English inline texts): after brandText(), each remaining "Orca" must be one of the
//     kept names (bots, Company apps, wake word, the original project's services, command line, names in code). This part FAILS
//     on any other remaining "Orca".
//  2. Plain texts in the source that do not go through a translation (errors, logs, agent text): reported by area with the reason
//     they stay. This part only reports. Run with APP_BRAND_REPORT=<file> to write the report.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APP_NAME, brandText, classifyOrca, remainingOrca } from './app-brand'

const LOCALES = join(process.cwd(), 'src/renderer/src/i18n/locales')

function* strings(value: unknown, path = ''): Generator<[string, string]> {
  if (typeof value === 'string') {
    yield [path, value]
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      yield* strings(child, path ? `${path}.${key}` : key)
    }
  }
}

const catalogs = readdirSync(LOCALES)
  .filter((name) => name.endsWith('.json'))
  .map((name) => ({ name, json: JSON.parse(readFileSync(join(LOCALES, name), 'utf8')) as unknown }))

// Plain source texts: area (path prefix) -> why those texts are not renamed. First match wins.
const SOURCE_AREAS: readonly [string, string][] = [
  ['src/cli/', 'command line help and agent guides: text that tells agents how to use the `orca` tools'],
  ['src/main/runtime/rpc/', 'server error texts; the web client and the CLI match some of them by text, so they stay as they are'],
  ['src/main/runtime/orchestration/', 'agent-to-agent messages (agents read them)'],
  ['src/main/bots/', 'bot preambles and notices for the bots (Orca Bot, Lead Bot) and their agents'],
  ['src/main/acp/', 'agent protocol texts read by agents and logs'],
  ['src/main/managed-server/', 'server install and restart logs and errors (shown only in logs and the remote-host error line)'],
  ['src/main/', 'main-process logs and errors (not a screen)'],
  ['src/shared/plugins/', 'plugin author texts and errors'],
  ['src/shared/', 'shared error and agent texts; code matches some of them by text'],
  ['src/knowledge-worker/', 'worker-internal texts and test data'],
  ['src/renderer/src/runtime/', 'connection-layer errors; renderer code matches them by text (for example "connection interrupted")'],
  ['src/renderer/src/web/runtime/', 'connection-layer errors; renderer code matches them by text'],
  ['src/renderer/src/web/preload-api/', 'technical errors of the browser fallback (shown in an error line only)'],
  ['src/preload/', 'browser-extension bridge errors (technical)'],
  ['src/knowledge-engine/', 'knowledge tree messages read by the knowledge worker'],
  ['src/renderer/src/', 'renderer error or label texts that are not translated']
]

function sourceFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '--', 'src/**/*.ts', 'src/**/*.tsx', 'src/**/*.mjs'], {
    maxBuffer: 1 << 28
  }).toString()
  return out
    .split('\n')
    .filter((file) => file && !/\.(test|fixture)\.|__fixtures__|\/locales\/|app-brand\//.test(file))
}

describe('remaining "Orca" in translated texts', () => {
  it('only names that stay are left, in every language', () => {
    const unexplained: string[] = []
    const reasons = new Map<string, number>()
    for (const { name, json } of catalogs) {
      for (const [key, text] of strings(json)) {
        for (const left of remainingOrca(brandText(text))) {
          if (left.reason.startsWith('NOT RENAMED')) {
            unexplained.push(`${name} ${key}: ${left.context}`)
          }
          reasons.set(left.reason, (reasons.get(left.reason) ?? 0) + 1)
        }
      }
    }
    expect(unexplained.slice(0, 20)).toEqual([])
    if (process.env.APP_BRAND_REPORT) {
      writeFileSync(
        `${process.env.APP_BRAND_REPORT}.catalog.txt`,
        [...reasons].map(([reason, count]) => `${count}\t${reason}`).join('\n')
      )
    }
  })

  it('the app name is not the original name', () => {
    expect(APP_NAME).not.toBe('Orca')
  })
})

describe('report: plain texts in the source that still say "Orca"', () => {
  // A line that belongs to a translated text (the key and the English default sit in the same call): not plain.
  const translated = /\b(?:t|tr|tt|translate\w*|useTranslate|Trans)\b\s*\(|defaults=|defaultValue|i18nKey|'(?:auto|web|settings|components)\.[\w.]+'/

  it('lists them by area', { timeout: 600_000 }, () => {
    const counts = new Map<string, number>()
    const examples = new Map<string, string[]>()
    for (const file of sourceFiles()) {
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, index) => {
        if (!line.includes('Orca') || /^\s*(\/\/|\*|\/\*)/.test(line)) {
          return
        }
        if (!classifyOrca(line).some((entry) => !entry.keepReason)) {
          return
        }
        if (translated.test(line) || translated.test(lines[index - 1] ?? '') || translated.test(lines[index - 2] ?? '')) {
          return
        }
        const area = SOURCE_AREAS.find(([prefix]) => file.startsWith(prefix))
        const key = `${area?.[0] ?? file}\t${area?.[1] ?? 'REVIEW: no reason written for this area'}`
        counts.set(key, (counts.get(key) ?? 0) + 1)
        const list = examples.get(key) ?? []
        if (list.length < 3) {
          list.push(`${file}:${index + 1}: ${line.trim().slice(0, 100)}`)
          examples.set(key, list)
        }
      })
    }
    if (process.env.APP_BRAND_REPORT) {
      const lines = [...counts].map(
        ([key, count]) => `${count}\t${key}\n${(examples.get(key) ?? []).map((line) => `    e.g. ${line}`).join('\n')}`
      )
      writeFileSync(`${process.env.APP_BRAND_REPORT}.source.txt`, lines.join('\n'))
    }
    expect(counts.size).toBeGreaterThan(0)
  })
})
