// Node cannot read the exit code of a process it did not start. A very small program holds the
// server's handle, so the code is known and the death is seen at once.

import type { ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { spawnProcess } from '@orca/process-host'

export const EXIT_WAITER_PROGRAM = 'orca-wait.exe'

/** Compiled once by the setup with the compiler Windows carries; absent, exit codes stay unknown. */
export const EXIT_WAITER_SOURCE = `
public static class OrcaExitWaiter {
  public static int Main(string[] args) {
    var process = System.Diagnostics.Process.GetProcessById(int.Parse(args[0]));
    var handle = process.Handle;
    process.WaitForExit();
    System.Console.WriteLine(process.ExitCode);
    return 0;
  }
}`

export function createExitWaiter(programPath: string, onExit: () => void) {
  const codes = new Map<number, number>()
  let watched: { pid: number; child: ChildProcess } | null = null
  return {
    watch(pid: number): void {
      if (watched?.pid === pid || !existsSync(programPath)) {
        return
      }
      watched?.child.kill()
      const child = spawnProcess({
        program: programPath,
        args: [String(pid)],
        stdio: ['ignore', 'pipe', 'ignore']
      })
      watched = { pid, child }
      let out = ''
      child.stdout?.on('data', (chunk) => {
        out += String(chunk)
      })
      child.once('error', () => {})
      child.once('close', () => {
        const code = Number.parseInt(out, 10)
        if (Number.isInteger(code)) {
          codes.set(pid, code)
          onExit()
        }
      })
    },
    code: (pid: number): number | null => codes.get(pid) ?? null,
    stop(): void {
      watched?.child.kill()
    }
  }
}
