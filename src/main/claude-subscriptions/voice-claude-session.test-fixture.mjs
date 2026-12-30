// A stand-in for the Claude program, for tests only (haiku_adapter.test.mjs). It answers with a short fingerprint of the token it was
// given (never the token), and says what login material it was or was not given.
import { createHash } from 'node:crypto'

if (process.argv.includes('--version')) {
  console.log(
    process.argv.find((a) => a.startsWith('--fake-version='))?.slice(15) || '2.1.400 (Claude Code)'
  )
  process.exit(0)
}
// With --input-format stream-json it stays open and answers every message that asks for one, saying which process it is, how many
// answers it gave, and what it was told without answering. "SLOWLY" makes an answer long enough to be stopped.
if (process.argv.includes('--input-format')) {
  const say = (o) => console.log(JSON.stringify(o))
  const has = (flag) => process.argv.includes(flag)
  const finger = createHash('sha256')
    .update(process.env.CLAUDE_CODE_OAUTH_TOKEN ?? '')
    .digest('hex')
    .slice(0, 10)
  let told = []
  let answers = 0
  // The model it says it runs; a `set_model` request changes it, except to one that does not exist (answered with an error).
  let model = process.argv[process.argv.indexOf('--model') + 1] || 'claude-haiku-5-5'
  let running = null
  // Like the real program: a note (told, not asked) ends with an init line and an empty result of its own, after any answer in progress.
  // The session never writes a note on its own any more; a test fails if anybody does.
  let owed = 0
  const noteEnd = () => {
    say({
      type: 'system',
      subtype: 'init',
      model,
      apiKeySource: 'none',
      tools: [],
      mcp_servers: []
    })
    say({ type: 'result', subtype: 'success', is_error: false, result: '' })
  }
  const finish = (subtype) => {
    clearInterval(running)
    running = null
    say({ type: 'result', subtype, is_error: subtype !== 'success', result: '' })
    for (; owed > 0; owed -= 1) {
      noteEnd()
    }
  }
  let rest = ''
  process.stdin.on('data', (d) => {
    const lines = (rest + d).split('\n')
    rest = lines.pop()
    for (const line of lines) {
      const m = JSON.parse(line)
      if (m.type === 'control_request') {
        const known =
          m.request.subtype !== 'set_model' ||
          (/^claude-(haiku|sonnet|opus)-[0-9-]+$/.test(m.request.model) &&
            !m.request.model.includes('refused'))
        if (m.request.subtype === 'set_model' && known) {
          model = m.request.model
        }
        say({
          type: 'control_response',
          response: { subtype: known ? 'success' : 'error', request_id: m.request_id }
        })
        if (m.request.subtype === 'interrupt' && running) {
          finish('error_during_execution')
        }
        continue
      }
      if (m.shouldQuery === false) {
        told.push(m.message.content)
        if (running) {
          owed += 1
        } else {
          noteEnd()
        }
        continue
      }
      answers += 1
      say({
        type: 'system',
        subtype: 'init',
        model,
        apiKeySource: 'none',
        tools: has('--fake-tools') ? ['Bash'] : [],
        mcp_servers: []
      })
      if (has('--fake-limit')) {
        say({
          type: 'rate_limit_event',
          rate_limit_info: { status: 'rejected', isUsingOverage: false, resetsAt: 2000000000 }
        })
        continue
      }
      const text = (t) =>
        say({
          type: 'stream_event',
          event: { type: 'content_block_delta', delta: { type: 'text_delta', text: t } }
        })
      if (m.message.content.includes('DIE')) {
        process.exit(1)
      }
      if (m.message.content.includes('ERROR')) {
        finish('error_during_execution')
        continue
      }
      if (m.message.content.includes('SLOWLY')) {
        text('slow ')
        running = setInterval(() => text('slow '), 20)
        continue
      }
      text(
        `${finger} answer ${answers} told [${told.join(' | ')}] to ${m.message.content}${model === 'claude-haiku-5-5' ? '' : ` (on ${model})`}`
      )
      told = []
      finish('success')
    }
  })
  process.stdin.on('end', () => process.exit(0))
  await new Promise(() => {})
}
let prompt = ''
process.stdin.on('data', (d) => (prompt += d))
process.stdin.on('end', () => {
  const token = process.env.CLAUDE_CODE_OAUTH_TOKEN ?? ''
  const finger = token ? createHash('sha256').update(token).digest('hex').slice(0, 10) : 'none'
  const foreign =
    ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN'].filter((n) => process.env[n]).join(',') || 'none'
  const text = `fingerprint ${finger}; foreign ${foreign}; config ${process.env.CLAUDE_CONFIG_DIR ? 'own' : 'default'}`
  const line = (o) => console.log(JSON.stringify(o))
  line({
    type: 'system',
    subtype: 'init',
    model: 'claude-haiku-5-5',
    apiKeySource: 'none',
    tools: [],
    mcp_servers: []
  })
  if (process.argv.includes('--fake-limit')) {
    line({
      type: 'rate_limit_event',
      rate_limit_info: { status: 'rejected', isUsingOverage: false, resetsAt: 2000000000 }
    })
  } else {
    line({
      type: 'rate_limit_event',
      rate_limit_info: { status: 'allowed', isUsingOverage: false }
    })
  }
  line({
    type: 'stream_event',
    event: { type: 'content_block_delta', delta: { type: 'text_delta', text } }
  })
  line({ type: 'result', subtype: 'success', is_error: false, result: text, usage: {} })
})
