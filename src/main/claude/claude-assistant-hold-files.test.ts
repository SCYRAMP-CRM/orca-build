import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  assistantHoldWithFiles,
  readTextForHold,
  realPathForHold
} from './claude-assistant-hold-files'

let dir = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'hold-files-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const run = (command: string) =>
  assistantHoldWithFiles({
    tool: 'Bash',
    input: { command },
    cwd: dir,
    ownFolders: [dir],
    livePlaces: []
  })

describe('the hold with files read without blocking', () => {
  it('reads a script the call runs and holds what is in it', async () => {
    const script = join(dir, 'ship.sh').replace(/\\/g, '/')
    writeFileSync(script, 'echo hi\ngit push origin main\n', 'utf8')
    expect((await run(`bash "${script}"`)).act).toBe('hold')
  })

  it('lets a harmless script through', async () => {
    const script = join(dir, 'ok.sh').replace(/\\/g, '/')
    writeFileSync(script, 'echo hi\nls\n', 'utf8')
    expect(await run(`bash "${script}"`)).toEqual({ act: 'go' })
  })

  it('answers the same as the plain hold when the caller gives its own reads', async () => {
    const decision = await assistantHoldWithFiles({
      tool: 'Bash',
      input: { command: 'git push' },
      cwd: dir,
      ownFolders: [],
      livePlaces: [],
      readText: () => null,
      realPath: (path) => path
    })
    expect(decision.act).toBe('hold')
  })

  it('a missing file reads as null and a link path resolves to itself or its folder', async () => {
    expect(await readTextForHold(join(dir, 'none.sh'))).toBeNull()
    expect((await realPathForHold(join(dir, 'new', 'file.txt'))).toLowerCase()).toContain(
      'file.txt'
    )
  })
})
