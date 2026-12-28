import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import {
  claudeVersionIsolatesToken,
  probeVoiceClaudeIsolation,
  runVoiceClaudeReply,
  VoiceReplyRefused
} from './voice-claude-reply'

const FAKE = resolve(__dirname, '../../../config/voice-layer/fake_claude.mjs')
const dir = mkdtempSync(join(tmpdir(), 'voice-claude-reply-'))
afterAll(() => {
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {
    // A test Claude may still hold a file for a moment.
  }
})
const TOKEN = `sk-ant-oat01-${'R'.repeat(40)}`
const finger = (t: string): string => createHash('sha256').update(t).digest('hex').slice(0, 10)
const deps = (extra: string[] = []) => ({
  program: () => ({ command: process.execPath, prefixArgs: [FAKE, ...extra] }),
  workDir: join(dir, `w${Math.random().toString(36).slice(2, 8)}`)
})

describe('one voice reply, started by Orca with the lent token', () => {
  it('knows which Claude versions keep the token from tools and hooks', () => {
    expect(claudeVersionIsolatesToken('2.1.356 (Claude Code)')).toBe(false)
    expect(claudeVersionIsolatesToken('2.1.357 (Claude Code)')).toBe(true)
    expect(claudeVersionIsolatesToken('3.0.0')).toBe(true)
    expect(claudeVersionIsolatesToken('nothing')).toBe(false)
  })

  it('puts the token in the process environment only, with its own empty Claude folder', async () => {
    const calls: Array<{ args: string[]; env: Record<string, string> }> = []
    const spy = vi.fn(
      (command: string, args: string[], options: { env?: Record<string, string> }) => {
        calls.push({ args, env: options.env ?? {} })
        return spawn(command, args, options as never)
      }
    )
    const pieces: string[] = []
    const result = await runVoiceClaudeReply(
      {
        token: TOKEN,
        system: 'be short',
        prompt: 'hi',
        onText: (t) => pieces.push(t),
        onLimit: () => {}
      },
      { ...deps(), spawn: spy as never }
    )
    expect(result.text).toBe(pieces.join(''))
    expect(result.text).toContain(`fingerprint ${finger(TOKEN)}`)
    expect(result.text).toMatch(/foreign none; config own/)
    expect(calls).toHaveLength(1)
    expect(calls[0]!.args[calls[0]!.args.indexOf('--effort') + 1]).toBe('low')
    expect(JSON.stringify(calls[0]!.args)).not.toContain(TOKEN)
    expect(calls[0]!.env.CLAUDE_CODE_OAUTH_TOKEN).toBe(TOKEN)
    expect(calls[0]!.env.ANTHROPIC_API_KEY).toBeUndefined()
  })

  it('says what a reply took when the caller asks, and refuses a Claude that runs another model', async () => {
    const onUse = vi.fn()
    const ask = {
      token: TOKEN,
      system: 'x',
      prompt: 'hi',
      onText: () => {},
      onLimit: () => {},
      onUse
    }
    await runVoiceClaudeReply(ask, deps())
    expect(onUse).toHaveBeenCalledWith({
      tokensIn: 0,
      tokensOut: 0,
      weekPercent: null,
      fiveHourPercent: null
    })
    // The stand-in says it is Haiku whatever it was asked for.
    await expect(
      runVoiceClaudeReply({ ...ask, model: 'claude-sonnet-5-6' }, deps())
    ).rejects.toThrow(/locked-down/)
  })

  it('asks for little thinking unless told otherwise', async () => {
    const levels: string[] = []
    const spy = (command: string, args: string[], options: object) => {
      levels.push(args[args.indexOf('--effort') + 1]!)
      return spawn(command, args, options as never)
    }
    const request = { token: TOKEN, system: '', prompt: 'hi', onText: () => {}, onLimit: () => {} }
    await runVoiceClaudeReply(request, { ...deps(), spawn: spy as never })
    await runVoiceClaudeReply({ ...request, effort: 'medium' }, { ...deps(), spawn: spy as never })
    expect(levels).toEqual(['low', 'medium'])
  })

  it('refuses a Claude too old to keep the token from its tools', async () => {
    expect(await probeVoiceClaudeIsolation(deps(['--fake-version=2.1.200']))).toBe(false)
    expect(await probeVoiceClaudeIsolation(deps())).toBe(true)
    expect(
      await probeVoiceClaudeIsolation({
        program: () => ({ command: join(dir, 'missing') }),
        workDir: dir
      })
    ).toBe(false)
  })

  it('a full subscription is told to the caller and refused in plain words', async () => {
    const limit = vi.fn()
    await expect(
      runVoiceClaudeReply(
        { token: TOKEN, system: '', prompt: 'hi', onText: () => {}, onLimit: limit },
        deps(['--fake-limit'])
      )
    ).rejects.toBeInstanceOf(VoiceReplyRefused)
    expect(limit).toHaveBeenCalledWith(2_000_000_000_000)
  })
})
