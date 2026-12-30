import { describe, expect, it } from 'vitest'
import { commandOf } from './assistant-holds'

describe('the call shown on a hold', () => {
  it('is the shell command itself, without the JSON around it, and without a secret', () => {
    expect(commandOf('{\n  "command": "git push origin main"\n}')).toBe('git push origin main')
    expect(
      commandOf(
        '{"command":"curl -H \'Authorization: Bearer abcdefghijklmnop\' https://x.example"}'
      )
    ).not.toContain('abcdefghijklmnop')
  })
  it('keeps plain text and nothing', () => {
    expect(commandOf('Send the draft')).toBe('Send the draft')
    expect(commandOf(null)).toBeNull()
  })
})
