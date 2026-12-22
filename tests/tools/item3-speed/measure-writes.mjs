// Time a write, two refused calls and a five-read sequence through the CLI and MCP.
// usage: node measure-writes.mjs <rounds> <out-dir>   (server.mjs running, terminal-handle written)
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { openMcp, variants } from './routes.mjs'

const rounds = Number(process.argv[2] ?? 30)
const outDir = process.argv[3]
mkdirSync(outDir, { recursive: true })
const rawFile = join(outDir, 'raw.jsonl')
const record = (entry) =>
  appendFileSync(rawFile, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`)

const parse = (result) => JSON.parse(result.stdout.slice(result.stdout.indexOf('{')))
const warm = await openMcp()
const listed = await warm.client.callTool({ name: 'list_workspaces', arguments: {} })
const workspaces = JSON.parse(listed.content[0].text).workspaces
const target = workspaces[workspaces.length - 1].workspaceId
const quoted = (value) => ({
  'claude-powershell': `'${value}'`,
  'codex-powershell': `'${value}'`,
  'claude-git-bash': `'${value}'`,
  'direct-no-shell': value
})

/** `cli` answers one command line per route; `expect` is the error code a refusal must carry. */
const cases = [
  {
    name: 'rename workspace (write)',
    cli: (route, label) => [
      'worktree',
      'set',
      '--worktree',
      quoted(`id:${target}`)[route],
      '--display-name',
      label,
      '--json'
    ],
    mcp: (label) => ({ name: 'rename_workspace', arguments: { workspaceId: target, name: label } }),
    check: (value, label) => (value.worktree?.displayName ?? value.name) === label
  },
  {
    name: 'unknown item (refused)',
    refused: true,
    cli: () => ['bot', 'item', 'show', '999999', '--json'],
    mcp: () => ({ name: 'show_item', arguments: { item: '999999' } })
  },
  {
    name: 'unknown workspace (refused)',
    refused: true,
    cli: (route) => [
      'worktree',
      'show',
      '--worktree',
      quoted('id:no-such-workspace')[route],
      '--json'
    ],
    mcp: () => ({ name: 'show_workspace', arguments: { workspaceId: 'no-such-workspace' } })
  }
]
const sequence = [
  { cli: ['status'], mcp: { name: 'status', arguments: {} } },
  { cli: ['repo', 'list'], mcp: { name: 'list_projects', arguments: {} } },
  { cli: ['worktree', 'list'], mcp: { name: 'list_workspaces', arguments: {} } },
  { cli: ['agent', 'list'], mcp: { name: 'list_agents', arguments: {} } },
  { cli: ['worktree', 'ps'], mcp: { name: 'list_workspace_activity', arguments: {} } }
]

let failures = 0
const routes = [...Object.keys(variants), 'mcp-warm']
for (let round = 0; round <= rounds; round += 1) {
  const order = [...routes.slice(round % routes.length), ...routes.slice(0, round % routes.length)]
  for (const testCase of cases) {
    for (const route of order) {
      const label = `speed-${round}-${route}`
      const entry = { round, variant: route, call: testCase.name }
      try {
        if (route === 'mcp-warm') {
          const started = performance.now()
          const response = await warm.client.callTool(testCase.mcp(label))
          entry.ms = performance.now() - started
          const value = JSON.parse(response.content[0].text)
          if (testCase.refused) {
            entry.code = response.isError ? value.code : 'not-refused'
          } else if (response.isError || !testCase.check(value, label)) {
            throw new Error(`write not confirmed: ${response.content[0].text.slice(0, 200)}`)
          }
        } else {
          const result = await variants[route](testCase.cli(route, label))
          entry.ms = result.ms
          const value = parse(result)
          if (testCase.refused) {
            entry.code = value.ok ? 'not-refused' : value.error.code
          } else if (!value.ok || !testCase.check(value.result, label)) {
            throw new Error(`write not confirmed: ${result.stdout.slice(0, 200)}`)
          }
        }
        if (entry.code === 'not-refused') {
          throw new Error('a call that must be refused succeeded')
        }
      } catch (error) {
        failures += 1
        entry.error = error.message
      }
      record(entry)
    }
  }
  for (const route of order) {
    const entry = { round, variant: route, call: 'five reads in a row' }
    const started = performance.now()
    try {
      for (const step of sequence) {
        if (route === 'mcp-warm') {
          const response = await warm.client.callTool(step.mcp)
          if (response.isError) {
            throw new Error(response.content[0].text.slice(0, 200))
          }
        } else if (!parse(await variants[route]([...step.cli, '--json'])).ok) {
          throw new Error(`${step.cli.join(' ')} failed`)
        }
      }
    } catch (error) {
      failures += 1
      entry.error = error.message
    }
    entry.ms = performance.now() - started
    record(entry)
  }
  console.log(`round ${round}/${rounds} failures ${failures} at ${new Date().toISOString()}`)
}
await warm.client.close()

const rows = readFileSync(rawFile, 'utf8').trim().split('\n').map(JSON.parse)
const groups = new Map()
const codes = new Map()
for (const row of rows) {
  if (row.code) {
    codes.set(`${row.call}|${row.variant}`, row.code)
  }
  if (row.round > 0 && !row.error) {
    const key = `${row.call}|${row.variant}`
    groups.set(key, [...(groups.get(key) ?? []), row.ms])
  }
}
console.log('call | route | n | median | p95 | slowest | refusal code')
for (const [key, values] of [...groups].sort()) {
  const sorted = values.sort((a, b) => a - b)
  const middle = sorted.length >> 1
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
  const p95 = sorted[Math.ceil(0.95 * sorted.length) - 1]
  const [call, route] = key.split('|')
  console.log(
    `${call} | ${route} | ${sorted.length} | ${median.toFixed(1)} | ${p95.toFixed(1)} | ${sorted.at(-1).toFixed(1)} | ${codes.get(key) ?? ''}`
  )
}
