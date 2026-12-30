// git: what leaves the computer (push) and what throws work away.
import { insideOwnFolder, isUnresolved, normalizePath } from './paths'
import type { Word } from './shell-parse'
import { type Hold, type HoldContext, hold } from './types'

const GLOBAL_WITH_VALUE = new Set([
  '-c',
  '--exec-path',
  '--namespace',
  '--super-prefix',
  '--config-env'
])

/** What a git command does that the owner must say yes to, or null. */
export function gitHold(args: readonly Word[], context: HoldContext, source: string): Hold | null {
  let cwd = context.cwd
  let i = 0
  while (i < args.length && args[i]!.text.startsWith('-')) {
    const flag = args[i]!.text
    if (flag === '-C' && args[i + 1]) {
      cwd = normalizePath(args[i + 1]!.text, cwd)
      i += 2
    } else if (GLOBAL_WITH_VALUE.has(flag)) {
      i += 2
    } else {
      i += 1
    }
  }
  const sub = (args[i]?.text ?? '').toLowerCase()
  const rest = args.slice(i + 1)
  const texts = rest.map((r) => r.text)
  const flags = texts.filter((t) => t.startsWith('-'))
  const plain = rest.filter((r) => !r.text.startsWith('-'))
  const facts = { ...context, cwd }
  const own = (targets: readonly Word[]): boolean => {
    const checked = targets.length > 0 ? targets.map((t) => t.text) : ['.']
    return (
      !targets.some((t) => t.dynamic || isUnresolved(t.text)) &&
      checked.every((t) => insideOwnFolder(t, facts))
    )
  }
  const discard = (what: string, targets: readonly Word[]): Hold | null =>
    own(targets)
      ? null
      : hold(
          'delete',
          `${what}${targets.length > 0 ? ` ${targets.map((t) => t.text).join(', ')}` : ` in ${cwd}`}`
        )
  switch (sub) {
    case 'push': {
      const parts = plain.map((p) => p.text)
      return hold(
        'live',
        `Push ${parts.slice(1).join(' ') || 'the current branch'} to ${parts[0] ?? 'the default remote'} (git push)`
      )
    }
    case 'clean':
      return discard('Delete untracked files with git clean', plain)
    case 'reset':
      return flags.some((f) => f === '--hard')
        ? discard('Throw away all changes with git reset --hard', [])
        : null
    case 'checkout': {
      const dash = texts.indexOf('--')
      if (dash !== -1) {
        return discard('Throw away changes with git checkout --', rest.slice(dash + 1))
      }
      if (texts.includes('.')) {
        return discard('Throw away changes with git checkout .', [])
      }
      return flags.some((f) => /^(-f|--force|-B)$/.test(f))
        ? discard('Force a checkout, losing changes,', [])
        : null
    }
    case 'switch':
      return flags.some((f) => /^(-f|--force|--discard-changes)$/.test(f))
        ? discard('Force a switch, losing changes,', [])
        : null
    case 'restore':
      return flags.includes('--staged') &&
        !flags.includes('--worktree') &&
        !flags.some((f) => /^-[a-zA-Z]*W/.test(f))
        ? null
        : discard('Throw away changes with git restore', plain)
    case 'branch':
      return flags.some(
        (f) =>
          /^(-D|--delete)$/.test(f) && (f === '-D' || flags.some((g) => /^(-f|--force)$/.test(g)))
      ) ||
        flags.some((f) => /^-[a-zA-Z]*D[a-zA-Z]*$/.test(f)) ||
        (flags.includes('-d') && flags.includes('-f'))
        ? hold('delete', `Delete the branch ${plain.map((p) => p.text).join(', ')}`.trim())
        : null
    case 'stash':
      return /^(drop|clear)$/.test(texts[0] ?? '')
        ? hold('delete', `Throw away stashed work (git stash ${texts[0]})`)
        : null
    case 'worktree':
      return texts[0] === 'remove' ? discard('Remove a git worktree', plain.slice(1)) : null
    case 'rm':
      return discard('Delete files with git rm', plain)
    case 'gc':
    case 'prune':
      return flags.some((f) => f.startsWith('--prune') || f === '--expire=now')
        ? hold('delete', `Delete unreachable git history (${source})`)
        : null
    case 'reflog':
      return texts[0] === 'expire' || texts[0] === 'delete'
        ? hold('delete', 'Delete the git reflog')
        : null
    case 'filter-branch':
    case 'filter-repo':
      return hold('delete', 'Rewrite git history')
    case 'update-ref':
      return flags.some((f) => f === '-d') ? hold('delete', 'Delete a git reference') : null
    default:
      return null
  }
}
