// The watchdog's own program: it runs apart from the server, from a copy outside the releases.

import { parseArgs } from 'node:util'
import { ORCA_AGENT_SESSION_ID_ENV } from '../../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { askForOrca, handOver, printStatus, runWatchdog, stopOrca } from './orca-watchdog-commands'
import { addWatchdogStep, removeWatchdogStep, type WatchdogStep } from './watchdog-setup'

const USAGE = `usage: orca-watchdog <command> --config <file>
  run | stop | start | restart | status
  add-task | remove-task | add-shortcut | remove-shortcut
  hand-over start|stop|restart
  hand-over update publish|rollback [--commit <sha>] [--mode backend] [--preserve-daemon]
`

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    config: { type: 'string' },
    commit: { type: 'string' },
    mode: { type: 'string' },
    'preserve-daemon': { type: 'boolean' }
  }
})
const configPath = values.config

async function step(path: string, name: WatchdogStep, add: boolean): Promise<number> {
  const done = await (add ? addWatchdogStep : removeWatchdogStep)(path, name)
  process.stdout.write(`${name} ${done ? (add ? 'made' : 'removed') : 'failed'}\n`)
  return done ? 0 : 1
}

function usage(): number {
  process.stderr.write(USAGE)
  return 2
}

function handOverFrom(path: string, args: string[]): Promise<number> | number {
  const [kind, action] = args
  if (kind === 'start' || kind === 'stop' || kind === 'restart') {
    return handOver(path, { kind })
  }
  if (kind !== 'update' || (action !== 'publish' && action !== 'rollback')) {
    return usage()
  }
  const { commit, mode } = values
  return handOver(path, {
    kind,
    update: {
      action,
      commit,
      mode: mode === 'backend' || mode === 'web-only' ? mode : undefined,
      preserveDaemon: values['preserve-daemon'],
      session: process.env[ORCA_AGENT_SESSION_ID_ENV]
    }
  })
}

async function main(): Promise<number> {
  if (!configPath) {
    return usage()
  }
  const [command, ...rest] = positionals
  switch (command) {
    case 'run':
      return runWatchdog(configPath)
    case 'stop':
      return stopOrca(configPath, 'stopped by you')
    case 'start':
    case 'restart':
      return askForOrca(configPath, command)
    case 'status':
      return printStatus(configPath)
    case 'add-task':
    case 'remove-task':
      return step(configPath, 'task', command === 'add-task')
    case 'add-shortcut':
    case 'remove-shortcut':
      return step(configPath, 'shortcut', command === 'add-shortcut')
    case 'hand-over':
      return handOverFrom(configPath, rest)
    default:
      return usage()
  }
}

void main().then(
  (code) => {
    process.exitCode = code
  },
  (error: unknown) => {
    process.stderr.write(`${String(error)}\n`)
    process.exitCode = 1
  }
)
