// A stand-in for the Claude program, for tests only (haiku_adapter.test.mjs). It answers with a short fingerprint of the token it was
// given (never the token), and says what login material it was or was not given.
import { createHash } from 'node:crypto'

if (process.argv.includes('--version')) {
  console.log((process.argv.find((a) => a.startsWith('--fake-version='))?.slice(15)) || '2.1.400 (Claude Code)')
  process.exit(0)
}
let prompt = ''
process.stdin.on('data', (d) => (prompt += d))
process.stdin.on('end', () => {
  const token = process.env.CLAUDE_CODE_OAUTH_TOKEN ?? ''
  const finger = token ? createHash('sha256').update(token).digest('hex').slice(0, 10) : 'none'
  const foreign = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN'].filter((n) => process.env[n]).join(',') || 'none'
  const text = `fingerprint ${finger}; foreign ${foreign}; config ${process.env.CLAUDE_CONFIG_DIR ? 'own' : 'default'}`
  const line = (o) => console.log(JSON.stringify(o))
  line({ type: 'system', subtype: 'init', model: 'claude-haiku-5-5', apiKeySource: 'none', tools: [], mcp_servers: [] })
  if (process.argv.includes('--fake-limit')) {
    line({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', isUsingOverage: false, resetsAt: 2000000000 } })
  } else {
    line({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', isUsingOverage: false } })
  }
  line({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } })
  line({ type: 'result', subtype: 'success', is_error: false, result: text, usage: {} })
})
