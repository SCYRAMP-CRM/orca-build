// The GitHub command line: what publishes, merges or writes to a person.
import { anyFlag, plain, word } from './command-args'
import { type Hold, hold } from './types'

export function ghHold(args: readonly string[]): Hold | null {
  const a = plain(args)
  const group = word(a, 0)
  const verb = word(a, 1)
  if (group === 'gist') {
    return /^(view|list|clone)$/.test(verb)
      ? null
      : hold('public', `Publish a GitHub gist (gh gist ${verb})`)
  }
  if (group === 'repo') {
    if (verb === 'create') {
      return anyFlag(args, /^--(private|internal)$/)
        ? null
        : hold('public', 'Create a public GitHub repository')
    }
    if (verb === 'edit' && anyFlag(args, /^--visibility/)) {
      return hold('public', 'Change who can see a GitHub repository')
    }
    if (verb === 'delete') {
      return hold('delete', 'Delete a GitHub repository')
    }
    return /^(view|list|clone|fork|sync)$/.test(verb)
      ? verb === 'fork'
        ? hold('live', 'Fork a repository on GitHub')
        : null
      : hold('live', `Change a GitHub repository (gh repo ${verb})`)
  }
  if ((group === 'issue' || group === 'pr') && /^(create|comment|review)$/.test(verb)) {
    return hold(
      'person',
      `${verb === 'create' ? 'Open' : 'Write'} a GitHub ${group === 'pr' ? 'pull request' : 'issue'} ${verb === 'create' ? '' : `(${verb})`}`.trim()
    )
  }
  if (group === 'pr' && /^(merge|close|reopen|edit|ready|update-branch|lock|unlock)$/.test(verb)) {
    return hold('live', `GitHub: ${verb} a pull request`)
  }
  if (
    group === 'issue' &&
    /^(close|reopen|edit|delete|transfer|lock|unlock|pin|unpin|develop)$/.test(verb)
  ) {
    return hold('person', `GitHub: ${verb} an issue`)
  }
  if (
    group === 'release' ||
    (group === 'workflow' && verb === 'run') ||
    group === 'secret' ||
    group === 'variable' ||
    group === 'ruleset' ||
    (group === 'label' && verb !== 'list') ||
    (group === 'codespace' && verb === 'create')
  ) {
    return group === 'release' && /^(list|view|download)$/.test(verb)
      ? null
      : hold(group === 'codespace' ? 'paid' : 'live', `GitHub: ${group} ${verb}`)
  }
  if (group === 'workflow' && /^(enable|disable)$/.test(verb)) {
    return hold('live', `GitHub: ${verb} a workflow`)
  }
  if (group === 'api') {
    const method = args.findIndex((x) => /^(-X|--method)$/i.test(x))
    const given = /^-X./.test(args.find((x) => /^-X./.test(x)) ?? '')
      ? (args.find((x) => /^-X./.test(x)) ?? '').slice(2)
      : (args[method + 1] ?? '')
    const fields = anyFlag(args, /^(-f|-F|--field|--raw-field|--input)$/)
    return ((method !== -1 || /^-X./.test(args.find((x) => /^-X./.test(x)) ?? '')) &&
      !/^(get|head)$/i.test(given)) ||
      (fields && !/^(get|head)$/i.test(given))
      ? hold('live', `Change something on GitHub (gh api ${given || 'POST'} ${a[1] ?? ''})`.trim())
      : null
  }
  return null
}
