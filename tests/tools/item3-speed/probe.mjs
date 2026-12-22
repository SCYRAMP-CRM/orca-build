// Check both routes reach the isolated runtime. usage: node probe.mjs [cli args...]
import { spawnSync } from 'node:child_process'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { CLI, DISPOSABLE, NODE, ORCA_EXE, agentEnv, mcpEnv } from './env.mjs'

const [mode, ...rest] = process.argv.slice(2)
if (mode === 'cli') {
  const result = spawnSync(ORCA_EXE, rest, { env: agentEnv(), cwd: DISPOSABLE, encoding: 'utf8' })
  console.log(result.status, result.stdout.slice(0, 6000), result.stderr.slice(0, 2000))
} else {
  const client = new Client({ name: 'item3-speed', version: '1' })
  const transport = new StdioClientTransport({
    command: NODE,
    // ITEM3_MCP_ENTRY names a packaged server, started as the host starts it.
    args: process.env.ITEM3_MCP_ENTRY ? [process.env.ITEM3_MCP_ENTRY] : [CLI, 'mcp', 'control'],
    env: mcpEnv(),
    cwd: DISPOSABLE,
    stderr: 'inherit'
  })
  await client.connect(transport)
  if (mode === 'list') {
    const { tools } = await client.listTools()
    console.log(tools.length)
    for (const tool of tools.filter((tool) => rest.some((word) => tool.name.includes(word)))) {
      console.log(tool.name, JSON.stringify(tool.inputSchema.properties ?? {}).slice(0, 300))
    }
  } else {
    const result = await client.callTool({ name: rest[0], arguments: JSON.parse(rest[1] ?? '{}') })
    console.log(JSON.stringify(result).slice(0, 4000))
  }
  await client.close()
}
