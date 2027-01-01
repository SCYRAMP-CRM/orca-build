// Repeated saves of a made-up large profile, with refused writes in the middle and at the end. Run it
// by hand inside a job object with a memory limit, never beside a full run:
//   ORCA_PROFILE_MEMORY_MB=2.8 ORCA_PROFILE_MEMORY_LOG=<file> vitest run <this file>
import { build } from 'esbuild'
import { spawn } from 'node:child_process'
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { hostWorktreeTarget } from '../../../../shared/worktree/host-qualified-identity'
import { openProfileStateDatabaseReadOnly } from '../../profile-state/database/profile-state-database'
import { readProfileStateSnapshot } from '../../profile-state/documents/profile-state-documents'
import { createLiveProfileStateStore } from '../../profile-state/startup/profile-state-live-store-factory'
import { ProfileStateWriterThread } from '../../profile-state/writer/profile-state-writer-thread'

const PROFILE_MB = Number(process.env.ORCA_PROFILE_MEMORY_MB ?? 0)
const WRITES = Number(process.env.ORCA_PROFILE_MEMORY_WRITES ?? 2000)
const LOG = process.env.ORCA_PROFILE_MEMORY_LOG ?? ''
const ENTRY_TEXT = 1800
const MB = 1024 * 1024

const log = (line: string): void => {
  if (LOG) {
    appendFileSync(LOG, `${line}\n`)
  }
}
const idOf = (index: number): string => `repo-1::/work/${index}`
const text = (mark: string): string => mark.padEnd(ENTRY_TEXT, 'x')

/** What the heap keeps once garbage is gone, which tells a leak from a heap that is only roomy. */
function retainedHeap(): number {
  setFlagsFromString('--expose-gc')
  runInNewContext('gc')()
  return process.memoryUsage().heapUsed
}

/** This process's private bytes once a second, from Windows. */
function watchPrivateBytes(): { latest: () => number; peak: () => number; stop: () => void } {
  let latest = 0
  let peak = 0
  const self = `${basename(process.execPath, '.exe')}:${process.pid}`
  const child = spawn('typeperf.exe', [`\\Process V2(${self})\\Private Bytes`, '-si', '1'], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore']
  })
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
    for (const [, value] of chunk.matchAll(/,"(\d+)\.\d+"/g)) {
      latest = Number(value)
      peak = Math.max(peak, latest)
    }
  })
  return { latest: () => latest, peak: () => peak, stop: () => child.kill() }
}

describe.skipIf(!PROFILE_MB)('repeated writes of a large profile', () => {
  // A measurement over thousands of real writes; it runs only when asked for.
  it('holds memory steady and keeps the latest state over refused writes', async () => {
    // Plain replacements, not vi.spyOn: a spy keeps every argument it saw and would look like a leak.
    console.error = () => {}
    const root = mkdtempSync(join(tmpdir(), 'orca-memory-'))
    const workerPath = join(root, 'profile-state-writer-worker-entry.js')
    await build({
      entryPoints: [
        resolve('src/main/persistence/profile-state/writer/profile-state-writer-worker-entry.ts')
      ],
      outfile: workerPath,
      bundle: true,
      platform: 'node',
      format: 'cjs',
      logLevel: 'silent'
    })
    const files = {
      dataFile: join(root, 'orca-data.json'),
      databaseFile: join(root, 'profile-state.db'),
      profileId: 'memory-test'
    }
    const open = async () =>
      (
        await createLiveProfileStateStore(
          { ...files, storageAuthority: 'runtime' },
          { workerPath, backupWorkerPath: join(root, 'no-backup-worker.js') }
        )
      ).store
    const store = await open()
    store.addRepo({
      id: 'repo-1',
      path: '/work',
      displayName: 'work',
      badgeColor: '#000',
      addedAt: 1
    })
    const entries = Math.round((PROFILE_MB * MB) / (ENTRY_TEXT + 250))
    for (let index = 0; index < entries; index++) {
      store.setWorktreeMeta(hostWorktreeTarget({ id: idOf(index), hostId: 'local' }), {
        comment: text(`start ${index}`)
      })
    }
    await store.flushPendingOrThrowAsync()

    const saved = (): { bytes: number; comment: (index: number) => string } => {
      const db = openProfileStateDatabaseReadOnly(files.databaseFile, files.profileId)
      try {
        const { json } = readProfileStateSnapshot(db.db)
        const state = JSON.parse(json)
        return {
          bytes: json.length,
          comment: (index) => String(state.worktreeMeta?.[idOf(index)]?.comment).replace(/x+$/, '')
        }
      } finally {
        db.db.close()
      }
    }

    const post = ProfileStateWriterThread.prototype.post
    let refuse = 0
    let refused = 0
    let commands = 0
    let largest = 0
    ProfileStateWriterThread.prototype.post = function (
      this: ProfileStateWriterThread,
      message: unknown
    ) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the writer sends only command objects to its worker.
      const { command } = message as { command: string }
      if (command.startsWith('write-')) {
        if (refuse > 0) {
          refuse -= 1
          refused += 1
          throw new DOMException('Data cannot be cloned, out of memory.', 'DataCloneError')
        }
        commands += 1
        largest = Math.max(largest, JSON.stringify(message).length)
      }
      post.call(this, message)
    }

    const memory = watchPrivateBytes()
    // ast-grep-ignore: test-no-real-time-wait -- lets the memory sampler take its first real samples.
    await new Promise((done) => setTimeout(done, 2_500))
    const mb = (bytes: number): number => Math.round(bytes / MB)
    const sample = (label: string): void => {
      const usage = process.memoryUsage()
      log(
        `${label} private=${mb(memory.latest())}MB rss=${mb(usage.rss)}MB heap=${mb(usage.heapUsed)}MB ` +
          `retainedHeap=${mb(retainedHeap())}MB ` +
          `writes=${commands} refused=${refused}`
      )
    }
    log(`profile=${(saved().bytes / MB).toFixed(1)}MB entries=${entries} writes=${WRITES}`)
    sample('write 0')
    let last = 0
    const change = (step: number): void => {
      last = step % entries
      store.setWorktreeMeta(hostWorktreeTarget({ id: idOf(last), hostId: 'local' }), {
        comment: text(`step ${step}`)
      })
    }
    // ast-grep-ignore: test-no-wall-clock -- a measurement that is only printed.
    const started = Date.now()
    for (let step = 1; step <= WRITES; step++) {
      if (step === Math.floor(WRITES / 2)) {
        refuse = 5
      }
      change(step)
      if (step % 5 === 0) {
        store.updateUI({ sidebarWidth: 200 + (step % 100) })
      }
      // Every 200th save rebuilds the whole state, the costliest path there is.
      await store
        .flushPendingOrThrowAsync(
          step % 200 === 0 ? { fullCheckpoint: true } : { trackedOnly: true }
        )
        .catch(() => {})
      if (step % Math.floor(WRITES / 10) === 0) {
        sample(`write ${step}`)
      }
    }
    log(
      // ast-grep-ignore: test-no-wall-clock -- a measurement that is only printed.
      `largest command=${(largest / 1024).toFixed(0)}KB seconds=${Math.round((Date.now() - started) / 1000)}`
    )

    // The last change is refused and nothing else happens: what would a crash now leave behind?
    refuse = 1
    change(WRITES + 1)
    // ast-grep-ignore: test-no-real-time-wait -- the writer's retry runs in its own thread, which a fake clock does not move.
    await new Promise((done) => setTimeout(done, 5_000))
    const onDisk = saved().comment(last)
    log(
      `after a refused last write, 5s later: disk has "${onDisk}" (latest is "step ${WRITES + 1}")`
    )
    sample('end')
    log(`peak private=${mb(memory.peak())}MB`)
    memory.stop()

    await store.freezeWritesAsync()
    const restarted = await open()
    const after = String(restarted.getAllWorktreeMeta()[idOf(last)]?.comment).replace(/x+$/, '')
    log(`after restart: "${after}", entries=${Object.keys(restarted.getAllWorktreeMeta()).length}`)
    await restarted.freezeWritesAsync()
    rmSync(root, { recursive: true, force: true })
    expect(after).toBe(`step ${WRITES + 1}`)
  }, 600_000)
})
