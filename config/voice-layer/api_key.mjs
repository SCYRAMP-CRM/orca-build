// Reads the Claude API key the owner saved with key-tool\set-claude-api-key.cmd (item 357).
// The key file is encrypted by Windows for this user. This module starts PowerShell on key-tool\claude-api-key.ps1, which decrypts it and
// writes it to standard output only. The key lives in the returned string: it is never put on a command line, in an environment
// variable, in a file, in a log or in an error message.
import { execFile } from 'node:child_process'
import path from 'node:path'

const TOOL = path.join(import.meta.dirname, 'key-tool', 'claude-api-key.ps1')

/** The two sentences the voice says when the key cannot be had. */
export const KEY_WORDS = {
  no_key: "I can't find an API key on this PC.",
  key_unreadable: "The saved API key can't be read. Please save it again."
}

function run(action, { dir, powershell = 'powershell.exe', timeoutMs = 20_000, tool = TOOL } = {}) {
  return new Promise((resolve) => {
    // The arguments hold only the script's path, the action and (tests only) a folder: never the key.
    const args = [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      tool,
      '-Action',
      action
    ]
    if (dir) {
      args.push('-Dir', dir)
    }
    execFile(
      powershell,
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 64 * 1024, encoding: 'utf8' },
      (error, stdout, stderr) =>
        resolve({ error, stdout: stdout ?? '', stderr: String(stderr ?? '').trim() })
    )
  })
}

/**
 * The saved key: {ok: true, key} or {ok: false, code: 'no_key' | 'key_unreadable', words}.
 * Nothing but the key goes to standard output; any other outcome says so with a code and a sentence for the voice.
 */
export async function readApiKey(options = {}) {
  const { error, stdout, stderr } = await run('Read', options)
  const key = stdout.trim()
  if (!error && key) {
    return { ok: true, key }
  }
  const code = stderr.startsWith('no_key') ? 'no_key' : 'key_unreadable'
  return { ok: false, code, words: KEY_WORDS[code] }
}

/** Whether a key is saved, without decrypting anything. */
export async function apiKeyStored(options = {}) {
  const { error } = await run('Status', options)
  return !error
}

/** The folder in use (for the owner's information and for the tests). */
export async function apiKeyFolder(options = {}) {
  return (await run('Where', options)).stdout.trim()
}
