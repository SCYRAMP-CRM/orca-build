import type { ProfileStateWriterCommand } from './profile-state-writer-protocol'

/** Sizes and counts of profile writes since the last reading; never what they hold. */
export type ProfileStateWriteStats = {
  writes: number
  /** Text handed to the writer thread, in UTF-16 units (bytes for a whole-state payload). */
  chars: number
  maxChars: number
  failures: number
}

const emptyStats = (): ProfileStateWriteStats => ({ writes: 0, chars: 0, maxChars: 0, failures: 0 })

let stats = emptyStats()

function isWrite(command: ProfileStateWriterCommand['command'] | 'initialize'): boolean {
  return command.startsWith('write-')
}

/** Adds up lengths only; nothing is copied or converted to measure it. */
function commandChars(command: ProfileStateWriterCommand): number {
  if (command.command === 'write-state') {
    return command.payload.byteLength
  }
  let chars = 0
  if ('replacements' in command) {
    for (const { payload } of command.replacements) {
      chars += payload?.length ?? 0
    }
  }
  if ('patches' in command) {
    for (const patch of command.patches ?? []) {
      for (const operation of patch.operations) {
        chars += operation.kind === 'set' ? operation.payload.length : 0
      }
    }
  }
  if ('runPayloads' in command) {
    for (const payload of command.runPayloads ?? []) {
      chars += payload.length
    }
  }
  // Run rows sent as a patch are not counted: walking them would cost more than they weigh.
  return chars
}

export function recordProfileStateWriteSent(command: ProfileStateWriterCommand): void {
  if (!isWrite(command.command)) {
    return
  }
  const chars = commandChars(command)
  stats.writes += 1
  stats.chars += chars
  stats.maxChars = Math.max(stats.maxChars, chars)
}

export function recordProfileStateWriteFailed(
  command: ProfileStateWriterCommand['command'] | 'initialize'
): void {
  if (isWrite(command)) {
    stats.failures += 1
  }
}

/** Returns the totals and starts a new reading. */
export function takeProfileStateWriteStats(): ProfileStateWriteStats {
  const taken = stats
  stats = emptyStats()
  return taken
}
