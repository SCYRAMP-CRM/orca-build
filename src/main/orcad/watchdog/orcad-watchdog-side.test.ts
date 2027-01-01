import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { structuredAgentSessionTeardownTrigger } from '../../runtime/agent-session/installation/structured-agent-session-runtime-teardown'
import { noteStopAsked } from './orcad-watchdog-side'

let app: string

beforeEach(() => {
  app = mkdtempSync(join(tmpdir(), 'orca-watchdog-side-'))
  mkdirSync(join(app, 'build-releases'), { recursive: true })
})

afterEach(() => {
  rmSync(app, { recursive: true, force: true })
})

describe('a stop the server is asked for', () => {
  const script = () => join(app, 'build-releases', 'aaaa', 'out', 'orcad', 'orcad-server.js')

  it('is an ordinary quit while no updater holds its lock', async () => {
    writeFileSync(join(app, 'build-releases', '.lock'), '')
    expect(await noteStopAsked(script())).toBe(false)
    expect(await noteStopAsked(join(app, 'elsewhere.js'))).toBe(false)
    expect(structuredAgentSessionTeardownTrigger()).toBe('quit')
  })
})
