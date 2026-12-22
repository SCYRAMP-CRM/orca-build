// Time identical read-only calls through the CLI (as agents launch it) and through MCP.
// usage: node measure.mjs <rounds> <out-dir>   (server.mjs running, terminal-handle written)
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  readFileSync,
  statfsSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { DISPOSABLE, NODE, ORCA_EXE, PROFILE, RT } from './env.mjs'
import { openMcp, run, variants } from './routes.mjs'

const rounds = Number(process.argv[2] ?? 30)
// A later first round repeats rounds that a disk burst disturbed, into the same raw file.
const firstRound = Number(process.argv[4] ?? 0)
const outDir = process.argv[3]
mkdirSync(outDir, { recursive: true })
const rawFile = join(outDir, 'raw.jsonl')
const { botId } = JSON.parse(readFileSync(join(DISPOSABLE, 'fixtures', 'seed.json'), 'utf8'))

// A second launcher copy whose script does nothing: orca.exe plus Node startup only.
const noopDir = join(RT, 'noop')
mkdirSync(noopDir, { recursive: true })
copyFileSync(ORCA_EXE, join(noopDir, 'orca.exe'))
writeFileSync(join(noopDir, 'noop.js'), '')
writeFileSync(
  join(noopDir, 'orca-launcher.cfg'),
  `node=${NODE}\ncli=${join(noopDir, 'noop.js')}\nuser-data=${PROFILE}\n`
)

const calls = [
  { name: 'status', cli: ['status'], tool: 'status', args: {} },
  { name: 'agent list', cli: ['agent', 'list'], tool: 'list_agents', args: {} },
  {
    name: 'bot item list',
    cli: ['bot', 'item', 'list', '--bot', 'Sample'],
    tool: 'list_items',
    args: { botId }
  },
  {
    name: 'bot item show',
    cli: ['bot', 'item', 'show', '1'],
    tool: 'show_item',
    args: { botId, item: '1' }
  },
  { name: 'worktree list', cli: ['worktree', 'list'], tool: 'list_workspaces', args: {} },
  { name: 'repo list', cli: ['repo', 'list'], tool: 'list_projects', args: {} },
  { name: 'worktree ps', cli: ['worktree', 'ps'], tool: null }
]

/** The identifiers both routes must agree on. */
function facts(name, value) {
  const sorted = (rows, key) =>
    (rows ?? [])
      .map((row) => row[key])
      .sort()
      .join(',')
  switch (name) {
    case 'status':
      return value.runtime?.appVersion ?? value.version
    case 'agent list':
      return String(value.agents.length)
    case 'bot item list':
      return sorted(value.items, 'uid')
    case 'bot item show':
      return `${value.item.uid}:${(value.events ?? value.activity ?? []).length}`
    case 'worktree list':
      return sorted(value.worktrees ?? value.workspaces, value.worktrees ? 'id' : 'workspaceId')
    case 'repo list':
      return sorted(value.repos ?? value.projects, value.repos ? 'id' : 'projectId')
    default:
      return String((value.worktrees ?? []).length)
  }
}

function cliResult(result) {
  if (result.code !== 0) {
    throw new Error(
      `CLI exit ${result.code}: ${result.stdout.slice(0, 300)} ${result.stderr.slice(0, 300)}`
    )
  }
  const parsed = JSON.parse(result.stdout.slice(result.stdout.indexOf('{')))
  if (!parsed.ok) {
    throw new Error(`CLI refused: ${parsed.error?.code}`)
  }
  return parsed.result
}

function mcpResult(response) {
  if (response.isError) {
    throw new Error(`MCP refused: ${response.content?.[0]?.text?.slice(0, 300)}`)
  }
  return JSON.parse(response.content[0].text)
}

let failures = 0
function record(entry) {
  appendFileSync(
    rawFile,
    `${JSON.stringify({ at: new Date().toISOString(), freeGB: freeGB(), ...entry })}\n`
  )
}
function freeGB() {
  const stats = statfsSync(DISPOSABLE)
  return Math.round((stats.bavail * stats.bsize) / 1e9)
}

async function timeCli(variant, call, round) {
  const result = await variants[variant](call ? [...call.cli, '--json'] : null)
  const entry = { round, variant, call: call?.name ?? 'shell only', ms: result.ms }
  try {
    if (call) {
      entry.facts = facts(call.name, cliResult(result))
    } else if (result.code !== 0) {
      throw new Error(`shell exit ${result.code}`)
    }
  } catch (error) {
    failures += 1
    entry.error = error.message
  }
  record(entry)
}

async function timeMcp(client, call, round) {
  const started = performance.now()
  const entry = { round, variant: 'mcp-warm', call: call.name }
  try {
    const response = await client.callTool({ name: call.tool, arguments: call.args })
    entry.ms = performance.now() - started
    entry.facts = facts(call.name, mcpResult(response))
  } catch (error) {
    failures += 1
    entry.error = error.message
  }
  record(entry)
}

async function mcpCold(round) {
  const { client, started, connected } = await openMcp()
  const response = await client.callTool({ name: 'status', arguments: {} })
  const called = performance.now()
  mcpResult(response)
  await client.listTools()
  const listed = performance.now()
  await client.close()
  record({ round, variant: 'mcp-cold', call: 'start+initialize', ms: connected - started })
  record({ round, variant: 'mcp-cold', call: 'first call', ms: called - connected })
  record({ round, variant: 'mcp-cold', call: 'start to first result', ms: called - started })
  record({ round, variant: 'mcp-cold', call: 'tools/list after', ms: listed - called })
}

async function components(round) {
  for (const variant of ['claude-powershell', 'codex-powershell', 'claude-git-bash']) {
    await timeCli(variant, null, round)
  }
  for (const [name, program, args] of [
    ['orca.exe + node no-op', join(noopDir, 'orca.exe'), []],
    ['node no-op', NODE, [join(noopDir, 'noop.js')]],
    ['orca --version (loads CLI, no runtime)', ORCA_EXE, ['--version']]
  ]) {
    const result = await run(program, args)
    record({
      round,
      variant: 'component',
      call: name,
      ms: result.ms,
      ...(result.code ? { error: `exit ${result.code}` } : {})
    })
  }
}

const warm = await openMcp()
const names = Object.keys(variants)
for (let round = firstRound; round <= rounds; round += 1) {
  // Round 0 is the first run of everything; it is reported apart from the warm numbers.
  for (const [index, call] of calls.entries()) {
    // Rotate which route goes first so no route always follows the same one.
    const order = [...names, ...(call.tool ? ['mcp-warm'] : [])]
    const shift = (round + index) % order.length
    for (const variant of [...order.slice(shift), ...order.slice(0, shift)]) {
      if (variant === 'mcp-warm') {
        await timeMcp(warm.client, call, round)
      } else {
        await timeCli(variant, call, round)
      }
    }
  }
  await components(round)
  await mcpCold(round)
  console.log(`round ${round}/${rounds} failures ${failures} at ${new Date().toISOString()}`)
}
await warm.client.close()
console.log('done', rawFile)
