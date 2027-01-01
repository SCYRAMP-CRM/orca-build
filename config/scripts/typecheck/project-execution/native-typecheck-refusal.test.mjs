import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { runNodeTestsTypecheck } from '../../../../mobile/scripts/check-node-tests-typecheck.mjs'
import {
  assertNativeTypecheckAllowed,
  selectTypecheckCompiler
} from './run-typecheck-projects-in-parallel.mjs'

const root = fileURLToPath(new URL('../../../..', import.meta.url))
const manifest = JSON.parse(
  readFileSync(new URL('../../../../package.json', import.meta.url), 'utf8')
)
const select = (compiler, options) =>
  selectTypecheckCompiler(compiler, {
    root,
    resolveBunExecutable: () => 'bun',
    env: {},
    ...options
  })

describe('native type check on Windows', () => {
  it('is refused', () => {
    expect(() => select('native', { platform: 'win32' })).toThrow('refused on Windows')
  })

  it('runs when a person allows it by name', () => {
    expect(
      select('native', { platform: 'win32', env: { ORCA_ALLOW_NATIVE_TYPECHECK: '1' } })
    ).toEqual({ compiler: 'native' })
  })

  it('stays available on other systems', () => {
    expect(select('native', { platform: 'linux' })).toEqual({ compiler: 'native' })
    expect(() => assertNativeTypecheckAllowed({ platform: 'darwin', env: {} })).not.toThrow()
  })

  it('leaves the default on Bun', () => {
    expect(select('auto', { platform: 'win32' })).toEqual({ compiler: 'bun', bunExecutable: 'bun' })
  })

  it.each([undefined, 'set ORCA_MOBILE_TYPECHECK_COMPILER=native'])(
    'does not suggest native when Bun is missing (%s)',
    (fallbackHint) => {
      const missing = () =>
        select('auto', {
          platform: 'win32',
          resolveBunExecutable: (_root, hint) => {
            expect(hint).toBeNull()
            return null
          },
          ...(fallbackHint ? { fallbackHint } : {})
        })
      expect(missing).toThrow(/is missing; run pnpm install\.$/)
    }
  )

  it.each([
    ['win32', 'bun'],
    ['linux', 'native']
  ])('checks the phone test bodies on %s with %s', (platform, expected) => {
    const run = vi.fn(() => ({ code: 0, stdout: '', stderr: '' }))
    runNodeTestsTypecheck({ root, run, platform, env: {}, resolveBunExecutable: () => 'bun' })
    const commands = run.mock.calls.map(([command]) => command)
    expect(commands.map((command) => (command.program === 'bun' ? 'bun' : 'native'))).toEqual([
      'native',
      'native',
      expected
    ])
    expect(commands[2].args).toEqual(expect.arrayContaining(['--listFiles', '--noEmit']))
  })

  it('is not reached by any package script', () => {
    const native = Object.entries(manifest.scripts).filter(([, command]) =>
      /--compiler=native|\btsc\b[^&]*(-p|--noEmit)/.test(command)
    )
    expect(native).toEqual([])
  })
})
