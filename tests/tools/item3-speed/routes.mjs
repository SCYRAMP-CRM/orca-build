// The routes under test: the CLI exactly as each agent launches it, and one MCP connection.
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { CLI, DISPOSABLE, NODE, ORCA_EXE, RT, agentEnv, mcpEnv } from './env.mjs'

const SYSTEM = process.env.SystemRoot ?? 'C:\\WINDOWS'
const POWERSHELL = `${SYSTEM}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`
const CMD = `${SYSTEM}\\System32\\cmd.exe`
const BASH = 'C:\\Program Files\\Git\\bin\\bash.exe'
const posix = (path) =>
  path.replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`).replaceAll('\\', '/')

// Claude's Git Bash sources a shell snapshot that sets PATH; point its CLI entry at the private one.
const snapshot = join(DISPOSABLE, 'bash-snapshot.sh')
writeFileSync(
  snapshot,
  readFileSync(process.env.ITEM3_BASH_SNAPSHOT, 'utf8').replace(
    /\/c\/Users\/[^:']*?\/cli\/bin/g,
    posix(join(RT, 'bin'))
  )
)

// Copied from the live Claude PowerShell tool's wrapper on this PC.
const CLAUDE_PROLOGUE =
  "try { $PSDefaultParameterValues['Out-File:Encoding'] = 'utf8' } catch {}; try { $global:ProgressPreference = 'SilentlyContinue' } catch {}; try { if ($PSVersionTable.PSVersion.Major -ge 7) { $ErrorView = 'ConciseView' } } catch {}; if ($ExecutionContext.SessionState.LanguageMode -eq 'FullLanguage') { try { $OutputEncoding = [System.Text.UTF8Encoding]::new() } catch {}; try { if ([Console]::InputEncoding.GetPreamble()) { [Console]::InputEncoding = [System.Text.UTF8Encoding]::new() } } catch {}; if ($null -ne $PSStyle) { try { $PSStyle.OutputRendering = 'PlainText' } catch {} } }; "
const claudeEpilogue = `\n; $_ec = if ($null -ne $LASTEXITCODE) { $LASTEXITCODE } elseif ($?) { 0 } else { 1 }\n; (Get-Location).Path | Out-File -FilePath '${join(DISPOSABLE, 'ps-cwd')}' -Encoding utf8 -NoNewline\n; if ($ExecutionContext.SessionState.LanguageMode -eq 'FullLanguage') { $host.SetShouldExit($_ec) } else { exit $_ec }`
const CLAUDE_BOOT =
  '$__claudeCodeScript = $env:CLAUDE_CODE_SHELL_LAUNCHER_SCRIPT; $env:CLAUDE_CODE_SHELL_LAUNCHER_SCRIPT = $null; try { if ($PSVersionTable.PSVersion.Major -ge 7) { $ErrorView = 0 } } catch {}; Invoke-Expression -Command $__claudeCodeScript'

export function run(program, args, { env = agentEnv(), verbatim = false } = {}) {
  return new Promise((resolve, reject) => {
    const started = performance.now()
    const child = spawn(program, args, {
      env,
      cwd: DISPOSABLE,
      windowsHide: true,
      windowsVerbatimArguments: verbatim,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    const out = []
    const err = []
    child.stdout.on('data', (chunk) => out.push(chunk))
    child.stderr.on('data', (chunk) => err.push(chunk))
    child.on('error', reject)
    child.on('close', (code) =>
      resolve({
        ms: performance.now() - started,
        code,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8')
      })
    )
  })
}

/** `command` is a CLI argument list, or null for the shell alone. */
export const variants = {
  'claude-powershell': async (command) => {
    const line = command ? `orca ${command.join(' ')}` : '$null'
    const output = join(DISPOSABLE, 'ps-output')
    const env = {
      ...agentEnv(),
      CLAUDE_CODE_SHELL_LAUNCHER_SCRIPT: `${CLAUDE_PROLOGUE}${line}${claudeEpilogue}`
    }
    const inner = `"${SYSTEM}\\System32\\chcp.com" 65001 >nul & "${POWERSHELL}" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "${CLAUDE_BOOT}" > "${output}" 2>&1`
    const result = await run(CMD, ['/d', '/s', '/c', `"${inner}"`], { env, verbatim: true })
    return { ...result, stdout: readFileSync(output, 'utf8') }
  },
  'codex-powershell': (command) =>
    run(POWERSHELL, ['-NoProfile', '-Command', command ? `orca ${command.join(' ')}` : '$null']),
  'claude-git-bash': (command) => {
    const line = command ? `orca ${command.join(' ')}` : 'true'
    const cwdFile = posix(join(DISPOSABLE, 'bash-cwd'))
    return run(BASH, [
      '-c',
      `source ${quote(posix(snapshot))} 2>/dev/null || true && \\builtin shopt -u extglob failglob 2>/dev/null || true && { eval ${quote(line)}; } && { pwd -PW 2>/dev/null >| ${quote(cwdFile)} || pwd -P >| ${quote(cwdFile)}; }`
    ])
  },
  'direct-no-shell': (command) => run(ORCA_EXE, command)
}

function quote(text) {
  return `'${text.replaceAll("'", `'\\''`)}'`
}

export async function openMcp() {
  const client = new Client({ name: 'item3-speed', version: '1' })
  const transport = new StdioClientTransport({
    command: NODE,
    args: process.env.ITEM3_MCP_ENTRY ? [process.env.ITEM3_MCP_ENTRY] : [CLI, 'mcp', 'control'],
    env: mcpEnv(),
    cwd: DISPOSABLE,
    stderr: 'inherit'
  })
  const started = performance.now()
  await client.connect(transport)
  return { client, started, connected: performance.now() }
}
