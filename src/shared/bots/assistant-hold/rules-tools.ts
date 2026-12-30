// What each well-known command line tool does that the owner must say yes to. Table by tool: the
// tool's name, then its words. Anything not named here is not a known danger (a compiled program is
// not seen, which the plan says plainly).
import { type Hold, hold } from './types'

import { anyFlag, plain, word } from './command-args'
import { ghHold } from './rules-gh'
import { READ_VERB, WRITE_VERB, cloudHold, clusterHold, packageHold } from './rules-infra'
import { CLOUD, DB, DEPLOY, KILL, MAIL, PACKAGERS, PAYMENT, REMOTE, SYSTEM } from './tool-names'

export function toolHold(name: string, args: readonly string[]): Hold | null {
  const first = plain(args)
  if (name === 'gh') {
    return ghHold(args)
  }
  if (
    name === 'npm' ||
    name === 'pnpm' ||
    name === 'yarn' ||
    name === 'bun' ||
    name === 'cargo' ||
    name === 'poetry' ||
    name === 'twine' ||
    name === 'gem' ||
    name === 'flit' ||
    name === 'mvn' ||
    name === 'gradle' ||
    name === 'dotnet' ||
    name === 'docker' ||
    name === 'podman' ||
    name === 'nerdctl'
  ) {
    return packageHold(name, args)
  }
  if (name === 'terraform' || name === 'tofu') {
    return /^(apply|destroy|import|taint|untaint|force-unlock|refresh)$/.test(word(first, 0)) ||
      (word(first, 0) === 'state' && /^(rm|mv|push)$/.test(word(first, 1))) ||
      (word(first, 0) === 'workspace' && word(first, 1) === 'delete')
      ? hold('live', `Run terraform ${first.slice(0, 2).join(' ')} (changes real infrastructure)`)
      : null
  }
  if (
    name === 'kubectl' ||
    name === 'helm' ||
    name === 'kustomize' ||
    name === 'k9s' ||
    name === 'minikube'
  ) {
    return clusterHold(name, first)
  }
  if (CLOUD.has(name)) {
    return cloudHold(name, first, args)
  }
  if (DEPLOY.has(name)) {
    return (first.slice(0, 3).some((t) => READ_VERB.test(t)) &&
      !first.slice(0, 3).some((t) => WRITE_VERB.test(t))) ||
      anyFlag(args, /^--(version|help)$/) ||
      (first.length === 0 && anyFlag(args, /^-(v|h)$/))
      ? null
      : hold('live', `Run ${name} ${first.slice(0, 3).join(' ')} (changes something online)`.trim())
  }
  if (PAYMENT.has(name)) {
    return /^(listen|logs|--version|version|help|login)$/.test(word(first, 0))
      ? null
      : hold('paid', `Run the ${name} tool: ${first.slice(0, 3).join(' ')}`.trim())
  }
  if (DB.has(name)) {
    return null
  }
  if (REMOTE.has(name)) {
    return hold(
      'live',
      `Connect to another computer with ${name} ${first.slice(0, 2).join(' ')}`.trim()
    )
  }
  if (
    name === 'rsync' &&
    args.some((a) => /^(rsync:\/\/|[\w.-]+@[\w.-]+:|[\w.-]{2,}:[^\\/])/.test(a))
  ) {
    return hold('live', 'Copy files to or from another computer with rsync')
  }
  if (MAIL.has(name)) {
    return hold(
      'person',
      `Send an email${first.length ? ` to ${first.find((t) => t.includes('@')) ?? first[0]}` : ''}`
    )
  }
  if (name === 'sc') {
    return /^(query|queryex|qc|qdescription|\\\\)/i.test(word(first, 0))
      ? null
      : hold('live', `Change a Windows service with sc ${first.slice(0, 2).join(' ')}`.trim())
  }
  if (name === 'reg') {
    return /^(query|export|compare)$/i.test(word(first, 0))
      ? null
      : hold('live', `Change the Windows registry (reg ${first.slice(0, 2).join(' ')})`.trim())
  }
  if (name === 'net' || name === 'net1') {
    return /^(user|localgroup|share|use|start|stop|accounts|group|config)$/i.test(word(first, 0))
      ? hold('live', `Change this computer with net ${first.slice(0, 2).join(' ')}`.trim())
      : null
  }
  if (name === 'systemctl' || name === 'service' || name === 'launchctl') {
    return /^(start|stop|restart|enable|disable|reload|mask|unmask|load|unload|bootstrap|bootout|kickstart)$/i.test(
      word(first, 0)
    ) || /^(start|stop|restart)$/i.test(word(first, 1))
      ? hold('live', `Change a service (${name} ${first.slice(0, 2).join(' ')})`)
      : null
  }
  if (
    name === 'ngrok' ||
    name === 'cloudflared' ||
    name === 'localtunnel' ||
    name === 'lt' ||
    (name === 'tailscale' && word(first, 0) === 'funnel') ||
    name === 'serveo'
  ) {
    return hold('public', `Open this computer to the internet with ${name}`)
  }
  if (PACKAGERS.has(name)) {
    return /^(install|upgrade|update|uninstall|remove|purge|add|del|delete)$/i.test(word(first, 0))
      ? hold(
          'live',
          `${word(first, 0)} software with ${name} ${first.slice(1, 3).join(' ')}`.trim()
        )
      : null
  }
  if (SYSTEM.has(name)) {
    if (
      (name === 'set-itemproperty' ||
        name === 'new-itemproperty' ||
        name === 'remove-itemproperty' ||
        name === 'set-item') &&
      !args.some((a) => /^(hk(lm|cu|cr|u|cc)|hkey_)/i.test(a.replace(/^-(literal)?path[:=]?/i, '')))
    ) {
      return null
    }
    return hold('live', `Change this computer with ${name} ${first.slice(0, 2).join(' ')}`.trim())
  }
  if (KILL.has(name)) {
    return hold('live', `Stop a process with ${name} ${args.join(' ')}`.trim())
  }
  return null
}

export function sqlDeletes(text: string): boolean {
  return /\b(drop\s+(table|database|schema|index|view|user|role)|delete\s+from|truncate\b|flushall|flushdb|\bdel\s+\S+)/i.test(
    text
  )
}

export function isDatabaseTool(name: string): boolean {
  return DB.has(name)
}

export const MIGRATION_WORDS =
  /^(prisma|drizzle-kit|knex|sequelize|sequelize-cli|typeorm|alembic|flyway|liquibase|dbmate|sqitch|rake|rails|artisan)$/
export function migrationHold(name: string, args: readonly string[]): Hold | null {
  const text = args.join(' ')
  return MIGRATION_WORDS.test(name) &&
    /\b(migrate|db:migrate|db push|push|upgrade|deploy|db:reset|db:drop|db execute|seed|rollback|migration:run|up|update)\b/i.test(
      text
    )
    ? hold('live', `Change a database (${name} ${plain(args).slice(0, 2).join(' ')})`)
    : null
}
