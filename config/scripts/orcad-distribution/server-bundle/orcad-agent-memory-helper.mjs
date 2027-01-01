// Compiles the agent memory guard with the C# compiler that is part of Windows: no toolchain to install.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { runProcessSync } from '@orca/process-host'
import {
  AGENT_MEMORY_HELPER_FILENAME,
  AGENT_MEMORY_HELPER_HASH_FILENAME
} from '../../../../src/shared/agent-memory-guard/agent-memory-helper-files.ts'

const SOURCES = ['MemoryGuard.cs', 'GuardProgram.cs']

export function windowsCSharpCompiler(env = process.env) {
  return join(
    env.SystemRoot ?? env.WINDIR ?? 'C:\\Windows',
    'Microsoft.NET',
    'Framework64',
    'v4.0.30319',
    'csc.exe'
  )
}

export function compileAgentMemoryHelper(root, output, compiler = windowsCSharpCompiler()) {
  mkdirSync(dirname(output), { recursive: true })
  const result = runProcessSync({
    program: compiler,
    args: [
      '/nologo',
      '/optimize+',
      '/warnaserror+',
      '/target:exe',
      '/r:System.Web.Extensions.dll',
      `/out:${output}`,
      ...SOURCES.map((name) => join(root, 'src', 'main', 'agent-memory-guard', 'helper', name))
    ],
    cwd: root,
    timeoutMs: 120_000
  })
  if (result.code !== 0) {
    throw new Error(`Agent memory helper did not compile:\n${result.stdout}${result.stderr}`)
  }
}

/** A slot built without a compiler ships without the guard, and chats run as they would anyway. */
export function stageOrcadAgentMemoryHelper(
  root,
  outputDir,
  target,
  host = { platform: process.platform, env: process.env }
) {
  if (!target.startsWith('win32-')) {
    return
  }
  const compiler = windowsCSharpCompiler(host.env)
  if (host.platform !== 'win32' || !existsSync(compiler)) {
    console.warn('[build-orcad] no C# compiler: this slot ships without the agent memory guard')
    return
  }
  const output = join(outputDir, AGENT_MEMORY_HELPER_FILENAME)
  compileAgentMemoryHelper(root, output, compiler)
  writeFileSync(
    join(outputDir, AGENT_MEMORY_HELPER_HASH_FILENAME),
    `${createHash('sha256').update(readFileSync(output)).digest('hex')}\n`
  )
}
