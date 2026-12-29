import assert from 'node:assert/strict'
import { test } from 'vitest'
import {
  checkDescription,
  checkLink,
  checkSubsetName,
  checkVarName,
  checkVarValue,
  ENV_SUGGESTIONS,
  envRank,
  isSecretName,
  isSection,
  mayShowName,
  mayShowValue,
  TAB_LIMITS,
  valueLooksSecret
} from './codebase-tabs'

test('secret-looking names are masked by default; plain names are not', () => {
  for (const n of [
    'API_TOKEN',
    'DB_PASSWORD',
    'SUPABASE_SERVICE_KEY',
    'JWT_SECRET',
    'DATABASE_URL_DSN',
    'SESSION_COOKIE',
    'PRIVATE_KEY',
    'AUTH_SALT',
    'DATABASE_URL',
    'DATABASE_URI',
    'DB_URL',
    'REDIS_URL',
    'MONGO_URI',
    'MONGODB_URI'
  ])
    assert.equal(isSecretName(n), true, n)
  for (const n of ['REGION', 'NODE_ENV', 'PORT', 'API_URL', 'BUCKET_NAME'])
    assert.equal(isSecretName(n), false, n)
})

test('the four sections are the only ones; the rest are refused', () => {
  for (const s of ['be', 'fe', 'deployment', 'database']) assert.equal(isSection(s), true)
  for (const s of ['ops', 'BE', '', undefined]) assert.equal(isSection(s), false)
})

test('a description: free text, trimmed, with a limit; empty is allowed (it clears)', () => {
  assert.deepEqual(checkDescription('  Node API  '), { ok: true, value: 'Node API' })
  assert.deepEqual(checkDescription(''), { ok: true, value: '' })
  assert.equal(checkDescription('x'.repeat(TAB_LIMITS.description + 1)).ok, false)
  assert.equal(checkDescription(42).ok, false)
})

test('a link needs a label and an http(s) address; a note is optional; a user name or password in the address is refused', () => {
  assert.deepEqual(
    checkLink({ label: ' Live ', url: ' https://app.example.com/x ', description: 'main' }),
    { ok: true, value: { label: 'Live', url: 'https://app.example.com/x', description: 'main' } }
  )
  assert.deepEqual(checkLink({ label: 'A', url: 'http://a.example' }), {
    ok: true,
    value: { label: 'A', url: 'http://a.example', description: '' }
  })
  assert.equal(checkLink({ label: '', url: 'https://a.example' }).ok, false)
  assert.equal(checkLink({ label: 'A', url: '' }).ok, false)
  assert.equal(checkLink({ label: 'A', url: 'ftp://a.example' }).ok, false)
  assert.equal(checkLink({ label: 'A', url: 'https://user:SYNTHETIC-pw@host.example/' }).ok, false)
  assert.equal(
    checkLink({
      label: 'A',
      url: 'https://a.example',
      description: 'x'.repeat(TAB_LIMITS.linkNote + 1)
    }).ok,
    false
  )
  assert.equal(checkLink(null).ok, false)
})

test('names: a subset name is text; a variable name is letters, digits, _ . - and not starting with a digit', () => {
  assert.equal(checkSubsetName('Frontend').ok, true)
  assert.equal(checkSubsetName('   ').ok, false)
  assert.equal(checkVarName('NEXT_PUBLIC_API.URL-2').ok, true)
  assert.equal(checkVarName('1ABC').ok, false)
  assert.equal(checkVarName('HAS SPACE').ok, false)
  assert.equal(checkVarName('A=B').ok, false)
  assert.equal(checkVarValue('').ok, true, 'an empty value is allowed')
  assert.equal(checkVarValue('x'.repeat(TAB_LIMITS.varValue + 1)).ok, false)
})

test('only a build tool public prefix or a plain name like NODE_ENV may be shown; everything else (a plain name, a name nobody has classified) is masked', () => {
  for (const n of [
    'NEXT_PUBLIC_API_URL',
    'NEXT_PUBLIC_SUPABASE_URL',
    'VITE_APP_NAME',
    'REACT_APP_TITLE',
    'EXPO_PUBLIC_REGION',
    'NUXT_PUBLIC_BASE',
    'PUBLIC_SITE',
    'NODE_ENV',
    'PORT',
    'TZ',
    'LOG_LEVEL',
    'LANG',
    'VERCEL_ENV',
    'NEXT_TELEMETRY_DISABLED',
    'CI'
  ])
    assert.equal(mayShowName(n), true, n)
  for (const n of [
    'REGION',
    'API_URL',
    'BUCKET_NAME',
    'WEBHOOK_URL',
    'LOGIN_CODE',
    'FEED',
    'DB_SCHEMA',
    'HOST',
    'next_public_x',
    'node_env',
    'MYNEXT_PUBLIC_X',
    'NEXT_PUBLIC',
    'PUBLICKEY',
    'PORT2',
    'NODE_ENV_X'
  ])
    assert.equal(mayShowName(n), false, n)
})

test('a public prefix is still hidden when the name has a secret word in it, or when it is a connection string by name', () => {
  for (const n of [
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'NEXT_PUBLIC_API_TOKEN',
    'VITE_AUTH_DOMAIN',
    'REACT_APP_PASSWORD',
    'NEXT_PUBLIC_DATABASE_URL',
    'EXPO_PUBLIC_DSN'
  ])
    assert.equal(mayShowName(n), false, n)
})

test('a value that is secret by its SHAPE is hidden whatever the name says (the detectors only veto)', () => {
  const CONN = 'postgresql' + '://svc.proj:SYNTHETIC-pw-5d2e@db.example.invalid:6543/postgres'
  assert.equal(valueLooksSecret(CONN), true)
  assert.equal(valueLooksSecret('https://user:SYNTHETIC-pw@host.example/'), true)
  assert.equal(valueLooksSecret(`gh${'p_'}${'a1'.repeat(12)}`), true)
  assert.equal(valueLooksSecret('A'.repeat(48)), true, 'a long bare key')
  assert.equal(valueLooksSecret(''), false, 'an empty value holds nothing')
  assert.equal(valueLooksSecret('https://synthetic-api.example.invalid'), false)
  assert.equal(mayShowValue('NEXT_PUBLIC_API_URL', 'https://synthetic-api.example.invalid'), true)
  assert.equal(mayShowValue('NODE_ENV', 'production'), true)
  assert.equal(
    mayShowValue('NEXT_PUBLIC_API_URL', CONN),
    false,
    'the name is allowed, the value is a connection string'
  )
  assert.equal(mayShowValue('REGION', 'ap-south-1'), false, 'the name is not on the list')
  assert.equal(
    mayShowValue('NEXT_PUBLIC_KEY', 'https://synthetic-api.example.invalid'),
    false,
    'a secret word in the name'
  )
})

test('the Env tab\'s sets: Dev, then Prod, then Preview and staging, then the rest; the "+" offers Dev, Prod and Preview', () => {
  assert.deepEqual([...ENV_SUGGESTIONS], ['Dev', 'Prod', 'Preview'])
  assert.deepEqual(['Dev', 'Development', 'local', 'dev (laptop)'].map(envRank), [0, 0, 0, 0])
  assert.deepEqual(['Prod', 'Production', 'live'].map(envRank), [1, 1, 1])
  assert.deepEqual(['Preview', 'Staging', 'stage', 'Test'].map(envRank), [2, 2, 2, 2])
  assert.deepEqual(['Backend', 'Frontend', 'QA'].map(envRank), [3, 3, 3])
  const sets = ['Backend', 'Preview', 'Prod', 'Dev']
  assert.deepEqual(
    [...sets].sort((a, b) => envRank(a) - envRank(b)),
    ['Dev', 'Prod', 'Preview', 'Backend']
  )
})
