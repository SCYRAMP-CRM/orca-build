// Fill the disposable runtime with synthetic projects, workspaces and one bot.
// Items come from seed-items.ts, since only a bot chat may write them.
// Bundle with esbuild, then run with the agent environment from env.mjs.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { RuntimeClient } from '../../../src/cli/runtime/client'

const fixtures = process.argv[2]!
const orca = process.argv[3]!

function cli(args: string[]): any {
  return JSON.parse(execFileSync(orca, [...args, '--json'], { encoding: 'utf8' })).result
}

async function seed(): Promise<void> {
  const repos: string[] = []
  // Safe to rerun: projects and workspaces are only made on an empty runtime.
  const existing = cli(['repo', 'list']).repos
  if (existing.length === 0) {
    for (let index = 1; index <= 3; index += 1) {
      const dir = join(fixtures, `sample-project-${index}`)
      mkdirSync(dir, { recursive: true })
      const git = (...args: string[]) => execFileSync('git', ['-C', dir, ...args])
      git('init', '-b', 'main')
      writeFileSync(join(dir, 'README.md'), 'synthetic fixture\n')
      git('add', 'README.md')
      git('-c', 'user.name=fixture', '-c', 'user.email=fixture@invalid', 'commit', '-m', 'fixture')
      repos.push(cli(['repo', 'add', '--path', dir]).repo.id)
    }
    for (const repo of repos) {
      for (let index = 1; index <= 3; index += 1) {
        cli(['worktree', 'create', '--repo', `id:${repo}`, '--name', `fixture-${index}`])
      }
    }
  }
  // Only the owner creates a bot, so this one call runs without the chat identity.
  delete process.env.ORCA_AGENT_SESSION_ID
  delete process.env.ORCA_STRUCTURED_SESSION
  // Read from the isolated server's own log; it is a paired (owner) client, not an agent.
  const client = new RuntimeClient(undefined, undefined, process.env.ITEM3_PAIR ?? null)
  const { result } = await client.call<{ bot: { id: string } }>('bots.create', {
    name: 'Sample',
    agent: 'claude',
    takingOver: true
  })
  writeFileSync(join(fixtures, 'seed.json'), JSON.stringify({ botId: result.bot.id }))
  console.log('seeded bot', result.bot.id)
}

void seed()
