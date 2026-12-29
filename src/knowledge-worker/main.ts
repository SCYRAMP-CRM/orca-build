import { existsSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import type { Numbers } from './apply-plan.ts'
import { claudeFromOrca, type Lent, noClaude, orcaCaller } from './claude.ts'
import { crmReader } from './crm-reader.ts'
import { connectEngine } from './engine-client.ts'
import { allowAgain, askToStop, log, onlyOne, stopWanted } from './guard.ts'
import { type Reader, type RunKind, runOnce } from './run.ts'
import { isNight, nightOf, readSettings } from './settings.ts'
import { WorkerState } from './state.ts'

// node src/knowledge-worker/main.ts [watch | night | light | read | stop | go] [--folder=<path>] [--from-orca]
//   watch  stays and runs by the clock (the ordinary way)      night, light  one run now
//   read   only brings the copy of the records up to date
//   stop   ends a run before its next step and holds the worker  go            lets it work again
const named = process.argv.find((word) => word.startsWith('--folder='))?.slice('--folder='.length)
const folder = named ?? process.env.ORCA_KNOWLEDGE_DIR
if (!folder || !existsSync(folder)) {
  console.error('Give the folder of the tree: --folder=<path>, or ORCA_KNOWLEDGE_DIR.')
  process.exit(2)
}
const command = process.argv[2] ?? 'watch'
if (command === 'stop' || command === 'go') {
  ;(command === 'stop' ? askToStop : allowAgain)(folder)
  process.exit(0)
}
const release = onlyOne(folder)
if (!release) {
  console.error('The worker is running already.')
  process.exit(3)
}
let ending = false
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    ending = true
  })
}
// Orca hands the worker it started one line on its input. When that input ends, Orca is gone and so is the worker, after its present step.
let lent: Lent | null = null
if (process.argv.includes('--from-orca')) {
  lent = await new Promise<Lent | null>((resolve) => {
    let line = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (chunk) => {
      line += chunk
      if (line.includes('\n')) {
        resolve(JSON.parse(line.slice(0, line.indexOf('\n'))) as Lent)
        line = ''
      }
    })
    process.stdin.on('end', () => {
      ending = true
      resolve(null)
    })
  })
}
const nothing: Reader = async () => {}

async function run(kind: RunKind | 'read', until: () => boolean): Promise<void> {
  const settings = readSettings(folder!)
  const state = new WorkerState(`${folder}/worker`)
  try {
    const read = settings.crm ? crmReader(settings.crm) : nothing
    const claude = lent
      ? claudeFromOrca(orcaCaller(process.env.ORCA_USER_DATA ?? ''), lent)
      : noClaude
    log(folder!, `${kind} started`)
    if (kind === 'read') {
      const counts: Numbers = {}
      await read(state, connectEngine(folder!), counts)
      log(folder!, 'read done', counts)
      return
    }
    const { numbers, stopped } = await runOnce(
      { engine: connectEngine(folder!), claude, state, read, settings },
      kind,
      until
    )
    log(folder!, `${kind} ${stopped ? 'paused' : 'done'}`, numbers)
  } catch (error) {
    // Only what kind of fault it was: a message may hold a piece of a record.
    log(folder!, `${kind} failed: ${error instanceof Error ? error.name : 'fault'}`)
    throw error
  } finally {
    state.close()
  }
}

const halted = (): boolean => ending || stopWanted(folder)
try {
  await (command === 'night' || command === 'light' || command === 'read'
    ? run(command, halted)
    : watch())
} catch (error) {
  console.error(error instanceof Error ? error.message : 'failed')
  process.exitCode = 1
} finally {
  release()
}

/** One night is run once; when it failed or the computer slept, it is tried again within the same hours. */
async function watch(): Promise<void> {
  let lastLight = Date.now()
  let faults = 0
  while (!ending) {
    const settings = readSettings(folder!)
    const now = new Date()
    const memory = new WorkerState(`${folder}/worker`)
    const night = nightOf(settings.night, now)
    const due = isNight(settings.night, now) && memory.mark('night') !== night && faults < 4
    const light =
      settings.lightEvery > 0 && now.getTime() - lastLight > settings.lightEvery * 60_000
    memory.close()
    if (!stopWanted(folder!) && (due || light)) {
      try {
        await run(
          due ? 'night' : 'light',
          () => halted() || (due && !isNight(settings.night, new Date()))
        )
        faults = 0
        if (due && !stopWanted(folder!)) {
          const after = new WorkerState(`${folder}/worker`)
          after.setMark('night', night)
          after.close()
        }
      } catch {
        faults += 1
      }
      lastLight = Date.now()
    }
    if (!isNight(settings.night, now)) {
      faults = 0
    }
    await wait(faults > 0 ? 10 * 60_000 : 30_000, undefined, { ref: true })
  }
}
