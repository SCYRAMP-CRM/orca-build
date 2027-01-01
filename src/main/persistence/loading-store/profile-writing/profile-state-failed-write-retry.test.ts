import { build } from 'esbuild'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { hostWorktreeTarget } from '../../../../shared/worktree/host-qualified-identity'
import { openProfileStateDatabaseReadOnly } from '../../profile-state/database/profile-state-database'
import { readProfileStateSnapshot } from '../../profile-state/documents/profile-state-documents'
import { createLiveProfileStateStore } from '../../profile-state/startup/profile-state-live-store-factory'
import { ProfileStateWriterThread } from '../../profile-state/writer/profile-state-writer-thread'
import type { Store } from '../store'

let bundleRoot: string
let workerPath: string
const roots: string[] = []
const stores: Store[] = []
const target = hostWorktreeTarget({ id: 'repo-1::/work/one', hostId: 'local' })

beforeAll(async () => {
  bundleRoot = mkdtempSync(join(tmpdir(), 'orca-retry-bundle-'))
  workerPath = join(bundleRoot, 'profile-state-writer-worker-entry.js')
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
})

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(stores.splice(0).map((store) => store.freezeWritesAsync()))
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})
afterAll(() => rmSync(bundleRoot, { recursive: true, force: true }))

type Files = { dataFile: string; databaseFile: string; profileId: string }

function profile(): Files {
  const root = mkdtempSync(join(tmpdir(), 'orca-retry-'))
  roots.push(root)
  return {
    dataFile: join(root, 'orca-data.json'),
    databaseFile: join(root, 'profile-state.db'),
    profileId: 'retry-test'
  }
}

async function open(files: Files): Promise<Store> {
  const { store } = await createLiveProfileStateStore(
    { ...files, storageAuthority: 'runtime' },
    { workerPath, backupWorkerPath: join(bundleRoot, 'no-backup-worker.js') }
  )
  stores.push(store)
  // Startup sweeps metadata whose repository is not registered.
  if (store.getRepos().length === 0) {
    store.addRepo({
      id: 'repo-1',
      path: '/work',
      displayName: 'work',
      badgeColor: '#000',
      addedAt: 1
    })
  }
  await store.flushPendingOrThrowAsync()
  return store
}

function savedComment(files: Files): string | undefined {
  const db = openProfileStateDatabaseReadOnly(files.databaseFile, files.profileId)
  try {
    const state = JSON.parse(readProfileStateSnapshot(db.db).json)
    return state.worktreeMeta?.[target.id]?.comment
  } finally {
    db.db.close()
  }
}

/** Refuses the next `times` writes the way Windows did: the message cannot be copied. */
function refuseWrites(times: number): { sent: unknown[]; refused: () => number } {
  const post = ProfileStateWriterThread.prototype.post
  let refused = 0
  const sent: unknown[] = []
  vi.spyOn(ProfileStateWriterThread.prototype, 'post').mockImplementation(function (
    this: ProfileStateWriterThread,
    message: unknown
  ) {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the writer sends only command objects to its worker.
    const command = (message as { command: string }).command
    if (command.startsWith('write-') && refused < times) {
      refused += 1
      throw new DOMException('Data cannot be cloned, out of memory.', 'DataCloneError')
    }
    sent.push(message)
    post.call(this, message)
  })
  return { sent, refused: () => refused }
}

describe('a failed profile write', () => {
  it('is written again with no further change, and is there after a restart', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const files = profile()
    const store = await open(files)
    store.setWorktreeMeta(target, { comment: 'first' })
    await store.flushPendingOrThrowAsync()
    const writes = refuseWrites(1)

    store.setWorktreeMeta(target, { comment: 'latest' })

    await vi.waitFor(() => expect(writes.refused()).toBe(1), { timeout: 5_000 })
    expect(savedComment(files)).toBe('first')
    await vi.waitFor(() => expect(savedComment(files)).toBe('latest'), { timeout: 8_000 })
    // No quit flush: the next start sees what a crash at this moment would have left.
    await store.freezeWritesAsync()
    const restarted = await open(files)
    expect(restarted.getAllWorktreeMeta()[target.id]?.comment).toBe('latest')
  })

  // Longer than usual: a real writer thread and four real attempts, about 8 s.
  it('waits longer after each failure and still writes once memory is back', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const files = profile()
    const store = await open(files)
    const writes = refuseWrites(3)

    store.setWorktreeMeta(target, { comment: 'latest' })

    // 1 s debounce, then retries after 1 s and 2 s: three attempts by about 4 s, the fourth 4 s on.
    // ast-grep-ignore: test-no-real-time-wait -- the retry delays run in the writer's own thread, which a fake clock does not move.
    await new Promise((done) => setTimeout(done, 5_500))
    expect(writes.refused()).toBe(3)
    expect(savedComment(files)).toBeUndefined()
    await vi.waitFor(() => expect(savedComment(files)).toBe('latest'), { timeout: 8_000 })
  }, 30_000)

  it('keeps sending only the changed entry after a write that never left this thread', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const files = profile()
    const store = await open(files)
    store.setWorktreeMeta(target, { comment: 'first' })
    store.setWorktreeMeta(hostWorktreeTarget({ id: 'repo-1::/work/two', hostId: 'local' }), {
      comment: 'untouched '.repeat(200)
    })
    await store.flushPendingOrThrowAsync()
    const writes = refuseWrites(1)

    store.setWorktreeMeta(target, { comment: 'latest' })
    await expect(store.flushPendingOrThrowAsync()).rejects.toThrow('could not be transferred')
    await store.flushPendingOrThrowAsync()

    expect(savedComment(files)).toBe('latest')
    expect(JSON.stringify(writes.sent)).not.toContain('untouched')
  })
})
