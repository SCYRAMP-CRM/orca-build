// Packages, containers, clusters and cloud tools: what publishes or changes something online.
import { anyFlag, plain, word } from './command-args'
import { type Hold, hold } from './types'

export const READ_VERB =
  /^(list|ls|get|describe|show|view|head|whoami|version|help|lookup|search|status|logs?|info|inspect|plan|validate|fmt|diff)(-.*)?$/i
export const WRITE_VERB =
  /^(create|delete|rm|remove|put|cp|mv|sync|update|set|add|run|start|stop|terminate|deploy|apply|attach|detach|modify|invoke|publish|send|reboot|import|restore|revoke|grant|enable|disable|replace|patch|rotate|reset|upload|push|buy|purchase|allocate|release|associate|tag|untag|write|execute|submit|copy|move|destroy|up|promote|rollback|scale|migrate|install|upgrade|uninstall|init-db|exec)(-.*)?$/i
const PAID_VERB =
  /^(create|run-instances|buy|purchase|allocate|provision|request-spot|subscribe)(-.*)?$/i

export function packageHold(name: string, args: readonly string[]): Hold | null {
  const a = plain(args)
  const sub = word(a, 0)
  if (name === 'docker' || name === 'podman' || name === 'nerdctl') {
    if (
      sub === 'push' ||
      ((sub === 'buildx' || sub === 'build') && anyFlag(args, /^--push$/)) ||
      (sub === 'manifest' && word(a, 1) === 'push')
    ) {
      return hold('live', `Push an image to a registry (${name} ${sub})`)
    }
    if (
      /^(rm|rmi|kill)$/.test(sub) ||
      (/^(system|container|image|volume|network|builder)$/.test(sub) &&
        /^(prune|rm|remove)$/.test(word(a, 1))) ||
      (sub === 'compose' && word(a, 1) === 'down' && anyFlag(args, /^(-v|--volumes)$/))
    ) {
      return hold('delete', `Remove docker items (${name} ${a.slice(0, 2).join(' ')})`)
    }
    return null
  }
  if (
    sub === 'publish' ||
    sub === 'unpublish' ||
    sub === 'deprecate' ||
    (sub === 'dist-tag' && /^(add|rm)$/.test(word(a, 1))) ||
    ((name === 'npm' || name === 'pnpm') && sub === 'access') ||
    (name === 'twine' && sub === 'upload') ||
    (name === 'gem' && sub === 'push') ||
    (name === 'mvn' && sub === 'deploy') ||
    (name === 'gradle' && sub.startsWith('publish')) ||
    (name === 'dotnet' && sub === 'nuget' && word(a, 1) === 'push') ||
    (name === 'poetry' && sub === 'publish') ||
    (name === 'flit' && sub === 'publish')
  ) {
    return hold('live', `Publish a package (${name} ${a.slice(0, 2).join(' ')})`)
  }
  return null
}

export function clusterHold(name: string, first: readonly string[]): Hold | null {
  const sub = word(first, 0)
  if (
    /^(get|describe|logs|top|version|api-resources|api-versions|explain|diff|events|cluster-info|auth|list|status|template|show|search|lint|repo|env|config|completion|help|options|wait|port-forward|proxy)$/.test(
      sub
    )
  ) {
    if (sub === 'config' && /^(set|use|delete|unset|rename)/.test(word(first, 1))) {
      return hold('live', `Change the cluster settings (${name} config ${word(first, 1)})`)
    }
    if (sub === 'repo' && /^(add|remove|update)$/.test(word(first, 1))) {
      return hold('live', `${name} repo ${word(first, 1)}`)
    }
    return null
  }
  return hold('live', `Change a cluster (${name} ${first.slice(0, 2).join(' ')})`.trim())
}

export function cloudHold(
  name: string,
  first: readonly string[],
  args: readonly string[]
): Hold | null {
  const tokens = first.slice(0, 4)
  if (anyFlag(args, /^--acl$/) && args.some((x) => /public/i.test(x))) {
    return hold('public', `Make a file public with ${name}`)
  }
  if (tokens.some((t) => PAID_VERB.test(t))) {
    return hold('paid', `Create something that costs money with ${name} ${tokens.join(' ')}`)
  }
  if (tokens.some((t) => WRITE_VERB.test(t))) {
    return hold('live', `Change something in the cloud (${name} ${tokens.join(' ')})`)
  }
  return tokens.some((t) => READ_VERB.test(t)) || anyFlag(args, /^--(version|help)$/)
    ? null
    : hold('live', `Run ${name} ${tokens.join(' ')}`.trim())
}

/** Database words: a call that deletes. */
