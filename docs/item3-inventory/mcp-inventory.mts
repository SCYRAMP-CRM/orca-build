import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const [root, destination] = process.argv.slice(2)
const projectRequire = createRequire(join(root, 'package.json'))
const load = (name: string) => import(pathToFileURL(projectRequire.resolve(name)).href)
const { Client } = await load('@modelcontextprotocol/sdk/client/index.js')
const { InMemoryTransport } = await load('@modelcontextprotocol/sdk/inMemory.js')
const { RuntimeClient } = await import(pathToFileURL(join(root, 'src/cli/runtime/client.ts')).href)
const { createOrcaControlMcp } = await import(
  pathToFileURL(join(root, 'src/cli/mcp/orca-control/server.ts')).href
)

async function inventory(principal: 'owner' | 'bot') {
  const server = createOrcaControlMcp(new RuntimeClient('unused', 1000, null, null), principal)
  const client = new Client({ name: 'source-audit', version: '1.0.0' })
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair()
  await server.connect(serverSide)
  await client.connect(clientSide)
  try {
    return (await client.listTools()).tools.map((tool: any) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema
    }))
  } finally {
    await client.close()
    await server.close()
  }
}

const owner = await inventory('owner')
const bot = await inventory('bot')
writeFileSync(destination, JSON.stringify({ owner, bot }, null, 2) + '\n')
console.log(JSON.stringify({ owner: owner.length, bot: bot.length, destination }))
