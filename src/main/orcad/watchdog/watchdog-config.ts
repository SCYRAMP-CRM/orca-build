// Written by the setup, read by the watchdog. It names the launcher's commands and files, so the
// watchdog starts and stops Orca the same way everything else does.

import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import { WATCHDOG_TIMING, type WatchdogTiming } from '../../../shared/orca-watchdog/watchdog-policy'

const commandSchema = lazyZodSchema(() =>
  z.object({ file: z.string().min(1), args: z.array(z.string()) })
)

const configSchema = lazyZodSchema(() =>
  z.object({
    /** A new value makes a running watchdog step aside for the new one. */
    version: z.string().min(1),
    dataDir: z.string().min(1),
    taskName: z.string().min(1),
    healthUrl: z.url(),
    /** The launcher's record of the server it started. */
    record: z.string().min(1),
    updateLock: z.string().min(1),
    start: commandSchema,
    stop: commandSchema,
    /** The updater, for an update a chat of the server asked for. */
    update: commandSchema.optional(),
    sides: z.array(
      z.object({ name: z.string().min(1), port: z.number().int(), start: commandSchema })
    ),
    logs: z.array(z.string()),
    /** The Stop shortcut: a name on the desktop, or a whole path. A test instance names its own. */
    shortcut: z.string().min(1),
    /** False keeps Windows notifications off, for a test instance. */
    notify: z.boolean().optional(),
    timing: z.record(z.string(), z.union([z.number(), z.array(z.number())])).optional()
  })
)

export type WatchdogCommand = { file: string; args: string[] }
export type WatchdogConfig = z.infer<typeof configSchema>

export async function readWatchdogConfig(path: string): Promise<WatchdogConfig> {
  return configSchema.parse(JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')))
}

export function watchdogTiming(config: WatchdogConfig): WatchdogTiming {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the schema admits only numbers and number lists; a name no reader knows is never read.
  return { ...WATCHDOG_TIMING, ...(config.timing as Partial<WatchdogTiming> | undefined) }
}
