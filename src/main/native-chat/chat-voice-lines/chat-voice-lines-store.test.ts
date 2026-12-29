import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createOrcaDataChatFileEntries } from '../chat-files/chat-file-cleanup-entries'
import {
  appendChatVoiceLines,
  chatVoiceLinesPath,
  chatVoiceLinesRoot,
  isChatVoiceLinesFileName,
  markCallLinesTold,
  unsentCallLines,
  MAX_CHAT_VOICE_LINES,
  parseChatVoiceLines,
  readChatVoiceLines,
  removeChatVoiceLines
} from './chat-voice-lines-store'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
let folder = ''
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'chat-voice-lines-'))
})
afterEach(async () => {
  await rm(folder, { recursive: true, force: true })
})

describe('the lines of a call, kept with the chat', () => {
  it('names a file only by the hash of a real chat id, and refuses anything else', () => {
    const path = chatVoiceLinesPath(folder, A)
    expect(path).not.toContain(A)
    expect(isChatVoiceLinesFileName(path.split(/[\\/]/).at(-1)!)).toBe(true)
    for (const bad of ['', '../x', 'a/b', '..\\..\\evil', 'con', `${A}/../${B}`]) {
      expect(() => chatVoiceLinesPath(folder, bad)).toThrow()
    }
  })

  it('keeps each chat to its own file, newer version of the same entry replacing the older', async () => {
    await appendChatVoiceLines(folder, A, [{ who: 'you', text: 'make a building', at: 10 }])
    await appendChatVoiceLines(folder, A, [
      { who: 'you', text: 'make a building', at: 10, messageId: 'orca:m1' },
      { who: 'voice', text: 'Got it.', at: 11 }
    ])
    await appendChatVoiceLines(folder, B, [{ who: 'you', text: 'other chat', at: 5 }])
    expect(await readChatVoiceLines(folder, A)).toEqual([
      { who: 'you', text: 'make a building', at: 10, messageId: 'orca:m1' },
      { who: 'voice', text: 'Got it.', at: 11 }
    ])
    expect((await readChatVoiceLines(folder, B)).map((line) => line.text)).toEqual(['other chat'])
    expect(await readChatVoiceLines(folder, '33333333-3333-4333-8333-333333333333')).toEqual([])
  })

  it('keeps only the newest 2,000 and only the known fields', async () => {
    const many = Array.from({ length: MAX_CHAT_VOICE_LINES + 50 }, (_, i) => ({
      who: 'you',
      text: `line ${i}`,
      at: i + 1,
      stranger: 'x'
    }))
    await appendChatVoiceLines(folder, A, many)
    const read = await readChatVoiceLines(folder, A)
    expect(read).toHaveLength(MAX_CHAT_VOICE_LINES)
    expect(read[0].text).toBe('line 50')
    expect(JSON.stringify(read)).not.toContain('stranger')
    await appendChatVoiceLines(folder, A, [
      { who: 'bad', text: 'x', at: 1 },
      null,
      'text',
      { who: 'you', text: 5, at: 1 }
    ])
    expect(await readChatVoiceLines(folder, A)).toHaveLength(MAX_CHAT_VOICE_LINES)
  })

  it('opens after a restart in the middle of a write: a half-written last line is dropped, the rest stays', async () => {
    await appendChatVoiceLines(folder, A, [{ who: 'you', text: 'first', at: 1 }])
    const path = chatVoiceLinesPath(folder, A)
    const text = await readFile(path, 'utf8')
    await writeFile(path, `${text}{"who":"voice","text":"cut sh`, 'utf8')
    expect((await readChatVoiceLines(folder, A)).map((line) => line.text)).toEqual(['first'])
    await appendChatVoiceLines(folder, A, [{ who: 'voice', text: 'second', at: 2 }])
    expect((await readChatVoiceLines(folder, A)).map((line) => line.text)).toEqual([
      'first',
      'second'
    ])
    expect(parseChatVoiceLines('not json\n\n{"who":"you","text":"ok","at":3}\n')).toHaveLength(1)
  })

  it('leaves no half file behind, and one write at a time per chat loses nothing', async () => {
    await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        appendChatVoiceLines(folder, A, [{ who: 'you', text: `n${i}`, at: i + 1 }])
      )
    )
    expect(await readChatVoiceLines(folder, A)).toHaveLength(30)
    expect((await readdir(chatVoiceLinesRoot(folder))).every(isChatVoiceLinesFileName)).toBe(true)
  })

  it('is gone when the chat is removed', async () => {
    await appendChatVoiceLines(folder, A, [{ who: 'you', text: 'x', at: 1 }])
    await removeChatVoiceLines(folder, A)
    expect(await readChatVoiceLines(folder, A)).toEqual([])
    await removeChatVoiceLines(folder, A)
  })

  it('is part of the chat clean-up: removed with the chat, swept when orphaned, never named by a chat id that is not one', async () => {
    const entry = createOrcaDataChatFileEntries({
      stateDirectory: folder,
      deleteSessionCheckpoints: async () => {}
    }).find((candidate) => candidate.name === 'chat-voice-lines')!
    await appendChatVoiceLines(folder, A, [{ who: 'you', text: 'x', at: 1 }])
    const listed = await entry.listCandidates!()
    expect(listed).toHaveLength(1)
    expect(listed[0].folderName).toMatch(/^[0-9a-f]{32}$/)
    expect(listed[0].minAgeMs).toBeGreaterThan(0)
    const record = { sessionId: 'terminal-1', provider: 'claude', lease: null } as never
    await entry.removeForChat(record)
    expect(await entry.listCandidates!()).toHaveLength(1)
    await entry.removeForChat({ ...(record as object), sessionId: A } as never)
    expect(await entry.listCandidates!()).toHaveLength(0)
  })

  it('says which lines the chat has not been told, and never tells a line twice or backwards', async () => {
    await appendChatVoiceLines(folder, A, [
      { who: 'you', text: 'first', at: 10 },
      { who: 'sent', text: 'became a message', at: 11 },
      { who: 'voice', text: 'answer', at: 12 },
      { who: 'you', text: 'replaced', at: 13, gone: true }
    ])
    const first = await unsentCallLines(folder, A)
    expect(first).toEqual({
      lines: [
        { who: 'owner', text: 'first' },
        { who: 'voice', text: 'answer' }
      ],
      upTo: 13
    })
    await markCallLinesTold(folder, A, first.upTo)
    await markCallLinesTold(folder, A, 5)
    expect(await unsentCallLines(folder, A)).toEqual({ lines: [], upTo: 13 })
    await appendChatVoiceLines(folder, A, [{ who: 'you', text: 'later', at: 20 }])
    expect((await unsentCallLines(folder, A)).lines).toEqual([{ who: 'owner', text: 'later' }])
    expect(isChatVoiceLinesFileName('0123456789abcdef0123456789abcdef.told')).toBe(true)
    await removeChatVoiceLines(folder, A)
    expect(await unsentCallLines(folder, A)).toEqual({ lines: [], upTo: 0 })
  })
  it('after a restart in the middle of a call the lines and the told mark are still there, and the call goes on from them', async () => {
    await appendChatVoiceLines(folder, A, [
      { who: 'you', text: 'before', at: 1 },
      { who: 'voice', text: 'answer', at: 2 }
    ])
    await markCallLinesTold(folder, A, 2)
    // The server stops here. A stray half file of a write that never got renamed lies beside the lines.
    await writeFile(
      `${chatVoiceLinesPath(folder, A)}.tmp-crashed`,
      '{"who":"you","text":"cut',
      'utf8'
    )
    // A new process knows nothing but the files: the service sends the lines it holds again, and new ones.
    await appendChatVoiceLines(folder, A, [
      { who: 'you', text: 'before', at: 1 },
      { who: 'you', text: 'after the restart', at: 3 }
    ])
    expect((await readChatVoiceLines(folder, A)).map((line) => line.text)).toEqual([
      'before',
      'answer',
      'after the restart'
    ])
    expect(await unsentCallLines(folder, A)).toEqual({
      lines: [{ who: 'owner', text: 'after the restart' }],
      upTo: 3
    })
  })
})
