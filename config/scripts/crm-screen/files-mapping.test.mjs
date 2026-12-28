import assert from 'node:assert/strict'
import { test } from 'vitest'
import { parseMapping } from './files-mapping.mjs'

test('A good list is read, and every bad entry is named in plain words while the good ones stay', () => {
  const ok = parseMapping(
    '[{"name":"Projects","source":"crm-projects"},{"name":" Archive ","source":"crm-projects"}]'
  )
  assert.deepEqual(ok.mounts, [
    { name: 'Projects', source: 'crm-projects' },
    { name: 'Archive', source: 'crm-projects' }
  ])
  assert.equal(ok.problems.length, 0)

  const mixed = parseMapping(
    '[{"name":"Good","source":"crm-projects"},{"name":"good","source":"crm-projects"},{"name":"A/B","source":"crm-projects"},{"name":"X","source":"nope"},{"name":"Y","source":"crm-projects","path":"/"},"text"]'
  )
  assert.deepEqual(
    mixed.mounts.map((m) => m.name),
    ['Good']
  )
  assert.deepEqual(
    mixed.problems.map((p) => p.entry),
    [2, 3, 4, 5, 6]
  )
  assert.match(mixed.problems[2].message, /not known here.*crm-projects/)
})

test('A broken file never throws and never yields a folder', () => {
  for (const text of ['', '   ', '{', '{}', '"x"', 'null', '[1', '\u0000']) {
    const result = parseMapping(text)
    assert.deepEqual(result.mounts, [])
    assert.ok(result.problems.length >= 1 && result.problems[0].message.length > 10)
  }
  const proto = parseMapping(
    '[{"name":"a","source":"constructor"},{"name":"b","source":"__proto__"}]'
  )
  assert.deepEqual(proto.mounts, [])
})

test('Without a file the list is Projects; a file that is there is never replaced by the default', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { createMappingReader } = await import('./files-mapping.mjs')
  const dir = mkdtempSync(join(tmpdir(), 'files-map-'))
  try {
    const read = createMappingReader(join(dir, 'files-mapping.json'))
    assert.equal(read().state, 'default')
    assert.deepEqual(read().mounts, [{ name: 'Projects', source: 'crm-projects' }])
    writeFileSync(join(dir, 'files-mapping.json'), '{ broken')
    assert.equal(read().state, 'invalid')
    assert.deepEqual(read().mounts, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
