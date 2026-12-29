import { describe, expect, it } from 'vitest'
import { formatEnvText, parseEnvText } from './env-text'

describe('parseEnvText', () => {
  it('reads plain lines, comments, export and blank lines', () => {
    const r = parseEnvText('# top\n\nA=1\nexport B = two words # trailing\nC=\n')
    expect(r.entries).toEqual([
      { name: 'A', value: '1' },
      { name: 'B', value: 'two words' },
      { name: 'C', value: '' }
    ])
    expect(r.badLines).toEqual([])
  })

  it('handles quotes, escapes and multi-line values', () => {
    const text = [
      "S='single # kept \\n raw'",
      'D="double \\"q\\" and\\nnewline"',
      'KEY="-----BEGIN FAKE-----',
      'line two',
      '-----END FAKE-----"',
      'AFTER=ok # note'
    ].join('\r\n')
    const r = parseEnvText(text)
    expect(r.entries.map((e) => e.name)).toEqual(['S', 'D', 'KEY', 'AFTER'])
    expect(r.entries[0].value).toBe('single # kept \\n raw')
    expect(r.entries[1].value).toBe('double "q" and\nnewline')
    expect(r.entries[2].value).toBe('-----BEGIN FAKE-----\nline two\n-----END FAKE-----')
    expect(r.entries[3].value).toBe('ok')
  })

  it('keeps a # that has no space before it, last repeated value wins, bad lines named by number only', () => {
    const r = parseEnvText('URL=http://x/#frag\nA=1\nA=2\nnot a line\nB="never closed\nC=3')
    expect(r.entries).toEqual([
      { name: 'URL', value: 'http://x/#frag' },
      { name: 'A', value: '2' },
      { name: 'C', value: '3' }
    ])
    expect(r.repeated).toEqual(['A'])
    expect(r.badLines).toEqual([4, 5])
  })

  it('reads back what formatEnvText writes', () => {
    const entries = [
      { name: 'PLAIN', value: 'abc' },
      { name: 'SPACED', value: ' lead and trail ' },
      { name: 'HASH', value: 'a #b' },
      { name: 'QUOTE', value: 'say "hi" \\ there' },
      { name: 'MULTI', value: 'one\ntwo\n' },
      { name: 'EMPTY', value: '' }
    ]
    expect(parseEnvText(formatEnvText(entries)).entries).toEqual(entries)
  })
})
