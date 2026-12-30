// Words that come before a command and do not change what it is: `sudo`, `time`, `FOO=1`, `env`, `npx`.
import type { Word } from './shell-parse'

const LEADING_KEYWORDS = new Set([
  'do',
  'then',
  'else',
  'elif',
  'if',
  'while',
  'until',
  '!',
  'time',
  'begin',
  'try',
  'finally',
  'catch',
  'foreach',
  'for',
  'in',
  'done',
  'fi',
  'esac',
  'end',
  '{',
  '}'
])
const WRAPPERS = new Set([
  'sudo',
  'doas',
  'nohup',
  'nice',
  'command',
  'builtin',
  'exec',
  'setsid',
  'stdbuf',
  'timeout',
  'call',
  'start',
  'cmd-x'
])
const RUNNERS = new Set(['npx', 'bunx', 'pnpx'])

export function stripPrefixes(words: Word[]): { words: Word[]; env: boolean } {
  let list = words
  let env = false
  for (let guard = 0; guard < 12 && list.length > 0; guard += 1) {
    const head = list[0]!
    const lower = head.text.toLowerCase()
    if (!head.quoted && LEADING_KEYWORDS.has(lower)) {
      list = list.slice(1)
    } else if (!head.quoted && /^[A-Za-z_][A-Za-z0-9_]*=/.test(head.text)) {
      list = list.slice(1)
      env = true
    } else if (
      /^\$[\w:.{}]+$/.test(head.text) &&
      (list[1]?.text === '=' || list[1]?.text === '+=') &&
      !head.quoted
    ) {
      list = list.slice(2)
    } else if (/^\$[\w:.{}]+=/.test(head.text) && !head.quoted) {
      list = list.slice(1)
    } else if (lower === 'env' && !head.quoted) {
      list = list.slice(1)
      while (
        list[0] &&
        (list[0].text.startsWith('-') || /^[A-Za-z_][A-Za-z0-9_]*=/.test(list[0].text))
      ) {
        list = list.slice(1)
      }
      env = true
    } else if (WRAPPERS.has(lower) && !head.quoted) {
      list = list.slice(1)
      while (list[0]?.text.startsWith('-')) {
        list = list.slice(
          list[0].text === '-u' || (/^\d+[smhd]?$/.test(list[1]?.text ?? '') && lower === 'timeout')
            ? 2
            : 1
        )
      }
    } else if (lower === 'timeout' || lower === 'nice') {
      list = list.slice(2)
    } else if (
      RUNNERS.has(lower) ||
      (lower === 'pnpm' && /^(dlx|exec)$/.test(list[1]?.text ?? '')) ||
      (lower === 'yarn' && list[1]?.text === 'dlx')
    ) {
      list = list.slice(lower === 'pnpm' || lower === 'yarn' ? 2 : 1)
      while (list[0]?.text.startsWith('-')) {
        list = list.slice(1)
      }
    } else {
      break
    }
  }
  return { words: list, env }
}
