// Run with: node --test config/scripts/release/artifact/release-artifact.node-test.mjs
// Publishing is tested only against a local folder and a loopback server.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { install, pack, publish } from './release-artifact-cli.mjs'
import { readJson, validateManifest, verifyRelease, webTreeHash } from './release-artifact.mjs'
import { ReleaseRefused } from './release-artifact-scan.mjs'
import { EXCLUDE_LIST, gitRunner, releaseToProd, snapshot } from './release-to-prod.mjs'

const commit = 'a'.repeat(40)
const sha = (value) => createHash('sha256').update(value).digest('hex')
const roots = []
after(() => Promise.all(roots.map((root) => rm(root, { recursive: true, force: true }))))

async function fixture(extra = {}) {
  const root = await mkdtemp(join(process.env.ORCA_TASK_TEMP ?? tmpdir(), 'artifact-'))
  roots.push(root)
  const release = join(root, 'release')
  const runtime = 'pretend runtime'
  const files = {
    'out/web/web-index.html': '<html></html>',
    'out/web/assets/app.js': 'x'.repeat(300_000),
    'out/web/assets/empty.css': '',
    'out/mobile-web/index.html': 'mobile',
    'out/orcad/orcad-server.js': 'server',
    'out/orcad/.runtime-node': sha(runtime),
    [`out/runtimes/node-${sha(runtime)}/node.exe`]: runtime,
    'out/orcad-prebuilds/manifest.json': '{}',
    'out/node-runtime-cache/skip.bin': 'build cache',
    'orca-build-release.json': '{"schema":1}',
    ...extra
  }
  const web = Object.entries(files)
    .filter(([path]) => path.startsWith('out/web/'))
    .map(([path, value]) => ({ path, sha256: sha(value) }))
  files['RELEASE.json'] = JSON.stringify({
    commit,
    host: 'SECRET-HOST',
    sourceRepo: 'C:\\private',
    builtAtUtc: '2026-12-21T00:00:00Z',
    backend: { status: 'built' },
    hashes: { webTreeSha256: webTreeHash(web).sha256 }
  })
  for (const [path, value] of Object.entries(files)) {
    await mkdir(dirname(join(release, path)), { recursive: true })
    await writeFile(join(release, path), value)
  }
  return { root, release, out: join(root, 'packed'), mock: join(root, 'remote') }
}

async function published(extra) {
  const at = await fixture(extra)
  const packed = await pack({ release: at.release, out: at.out })
  await publish({ dir: at.out, commit, mock: at.mock })
  return { ...at, ...packed }
}

test('a published release installs from a server with the same files and no build cache or private paths', async () => {
  const at = await published()
  const server = createServer(async (req, res) => {
    res.end(await readFile(join(at.mock, ...req.url.split('/').filter(Boolean))))
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  try {
    const from = `http://127.0.0.1:${server.address().port}`
    const releases = join(at.root, 'build-releases')
    const first = await install({ from, commit, releases })
    assert.equal(first.downloaded, true)
    assert.equal(first.releaseDir, join(releases, 'aaaaaaaa'))
    assert.equal(await readFile(join(first.releaseDir, 'out/web/assets/app.js'), 'utf8'), 'x'.repeat(300_000))
    assert.equal(existsSync(join(first.releaseDir, 'out/node-runtime-cache')), false)
    const receipt = await readFile(join(first.releaseDir, 'RELEASE.json'), 'utf8')
    assert.doesNotMatch(receipt + JSON.stringify(at.manifest), /SECRET-HOST|private/)
    await verifyRelease({ releaseDir: first.releaseDir, manifest: at.manifest })
    assert.equal((await install({ from, commit, releases })).downloaded, false)
  } finally {
    server.close()
  }
})

test('a changed download never becomes a release folder', async () => {
  const at = await published()
  const archive = join(at.mock, 'build-aaaaaaaa', at.manifest.archive.name)
  const bytes = await readFile(archive)
  bytes[bytes.length - 3] ^= 1
  await writeFile(archive, bytes)
  const releases = join(at.root, 'build-releases')
  await assert.rejects(install({ from: at.mock, commit, releases }), /damaged or was changed/)
  assert.equal(existsSync(join(releases, 'aaaaaaaa')), false)
})

test('a manifest cannot write outside the release folder', async () => {
  const at = await published()
  for (const path of ['../evil', 'out/web/../../evil', 'C:/evil', 'support/orca-win.ps1', 'out\\web\\evil']) {
    const manifest = structuredClone(at.manifest)
    manifest.files.push({ path, size: 1, sha256: 'b'.repeat(64) })
    assert.throws(() => validateManifest(manifest, commit), /Invalid file/)
  }
})

test('secrets, databases and this computer’s user path stop packing', async () => {
  for (const extra of [
    { 'out/web/assets/leak.js': `const k="ghp_${'a1'.repeat(18)}"` },
    { 'out/orcad/state.sqlite': 'data' },
    { 'out/web/assets/path.js': JSON.stringify(process.env.USERPROFILE ?? process.env.HOME) }
  ]) {
    const at = await fixture(extra)
    if (Object.keys(extra)[0].endsWith('path.js')) {
      // JSON escapes backslashes; write the raw path as a bundler would in a comment.
      await writeFile(join(at.release, 'out/web/assets/path.js'), `// ${process.env.USERPROFILE ?? process.env.HOME}`)
    }
    await assert.rejects(pack({ release: at.release, out: at.out }), /Not safe to publish/)
  }
})

test('the MCP folder must ship once the source has the MCP server', async () => {
  const source = { 'src/cli/mcp/orca-control/server.ts': 'source' }
  const missing = await fixture(source)
  await assert.rejects(pack({ release: missing.release, out: missing.out }), /out\/mcp/)
  const at = await published({
    ...source,
    'out/mcp/orca-control-server.js': 'mcp',
    'out/mcp/orca-control-tools.json': '[]',
    'out/mcp/README.md': 'tools'
  })
  const { releaseDir } = await install({ from: at.mock, commit, releases: join(at.root, 'build-releases') })
  assert.equal(await readFile(join(releaseDir, 'out/mcp/orca-control-server.js'), 'utf8'), 'mcp')
  await rm(join(releaseDir, 'out/mcp/orca-control-tools.json'))
  const manifest = await readJson(join(releaseDir, 'release-manifest.json'))
  await assert.rejects(verifyRelease({ releaseDir, manifest }))
})

test('the knowledge tree folders ship as program text only: no tests, no data, and a secret in them stops the pack', async () => {
  const folders = {
    'src/knowledge-engine/main.ts': 'engine',
    'src/knowledge-engine/package.json': '{"type":"module"}',
    'src/knowledge-engine/lookup.ts': 'lookup',
    'src/knowledge-engine/lookup.test.ts': 'a test',
    'src/knowledge-engine/engine-test-tree.ts': 'a test helper',
    'src/knowledge-engine/tsconfig.json': '{}',
    'src/knowledge-engine/tree.db': 'real data would be here',
    'src/knowledge-worker/main.ts': 'worker',
    'src/knowledge-worker/package.json': '{"type":"module"}',
    'src/knowledge-worker/rules/one.ts': 'rule',
    'src/knowledge-worker/test/run.test.ts': 'a test',
    'src/knowledge-worker/test/fixture.json': '{"made":"up"}',
    'src/main/knowledge/knowledge.ts': 'ordinary source stays out',
    // The engine asks for @orca/process-host by name, so the package's program text travels with it (nothing else of it).
    'node_modules/@orca/process-host/package.json': '{"name":"@orca/process-host"}',
    'node_modules/@orca/process-host/dist/run-process.js': 'host',
    'node_modules/@orca/process-host/dist/run-process.js.map': 'a map',
    'node_modules/@orca/process-host/dist/run-process.d.ts': 'types',
    'node_modules/@orca/process-host/src/run-process.ts': 'source',
    'node_modules/@orca/process-host/node_modules/tsx/index.js': 'a build tool'
  }
  const at = await published(folders)
  const { releaseDir } = await install({ from: at.mock, commit, releases: join(at.root, 'build-releases') })
  const names = at.manifest.files.map((file) => file.path).filter((path) => path.startsWith('src/'))
  assert.deepEqual(names, [
    'src/knowledge-engine/lookup.ts',
    'src/knowledge-engine/main.ts',
    'src/knowledge-engine/package.json',
    'src/knowledge-worker/main.ts',
    'src/knowledge-worker/package.json',
    'src/knowledge-worker/rules/one.ts'
  ])
  assert.equal(await readFile(join(releaseDir, 'src/knowledge-worker/rules/one.ts'), 'utf8'), 'rule')
  assert.equal(existsSync(join(releaseDir, 'src/knowledge-engine/tree.db')), false)
  assert.equal(existsSync(join(releaseDir, 'src/knowledge-worker/test')), false)
  assert.deepEqual(
    at.manifest.files.map((file) => file.path).filter((path) => path.startsWith('node_modules/')),
    ['node_modules/@orca/process-host/dist/run-process.js', 'node_modules/@orca/process-host/package.json']
  )
  // Without package.json the folder cannot start: the pack refuses instead of shipping half of it.
  const half = await fixture(folders)
  await rm(join(half.release, 'src/knowledge-worker/package.json'))
  await assert.rejects(pack({ release: half.release, out: half.out }), /knowledge-worker\/package\.json/)
  // A token inside the shipped program text stops the pack.
  const leak = await fixture({ ...folders, 'src/knowledge-worker/rules/one.ts': `const k="ghp_${'a1'.repeat(18)}"` })
  await assert.rejects(pack({ release: leak.release, out: leak.out }), /Not safe to publish/)
  // A release from before the knowledge tree needs neither folder.
  assert.ok((await pack({ release: (await fixture()).release, out: join(at.root, 'old') })).manifest)
  // The engine without the host package would not start: the pack refuses.
  const bare = await fixture({ ...folders })
  await rm(join(bare.release, 'node_modules/@orca/process-host/dist/run-process.js'))
  await assert.rejects(pack({ release: bare.release, out: bare.out }), /process-host/)
})

test('in a release folder the host package is a link to the workspace package: the pack carries the real files, never a link inside', async () => {
  const pkg = 'src/packages/process-host'
  const folders = {
    'src/knowledge-engine/main.ts': 'engine',
    'src/knowledge-engine/package.json': '{"type":"module"}',
    'src/knowledge-worker/main.ts': 'worker',
    'src/knowledge-worker/package.json': '{"type":"module"}',
    [`${pkg}/package.json`]: '{"name":"@orca/process-host"}',
    [`${pkg}/dist/run-process.js`]: 'host',
    [`${pkg}/dist/run-process.js.map`]: 'a map',
    [`${pkg}/node_modules/tsx/index.js`]: 'a build tool'
  }
  const at = await fixture(folders)
  await mkdir(join(at.release, 'node_modules/@orca'), { recursive: true })
  await symlink(join(at.release, pkg), join(at.release, 'node_modules/@orca/process-host'), 'junction')
  const packed = await pack({ release: at.release, out: at.out })
  assert.deepEqual(
    packed.manifest.files.map((file) => file.path).filter((path) => path.startsWith('node_modules/')),
    ['node_modules/@orca/process-host/dist/run-process.js', 'node_modules/@orca/process-host/package.json']
  )
  // A link inside the package is still refused.
  await symlink(join(at.release, 'src/knowledge-engine'), join(at.release, `${pkg}/dist/inner`), 'junction')
  await assert.rejects(pack({ release: at.release, out: join(at.root, 'again') }), /cannot contain links/)
})

test('GitHub publishing is refused without the owner’s approval of that commit', async () => {
  const at = await fixture()
  await pack({ release: at.release, out: at.out })
  await assert.rejects(publish({ dir: at.out, commit, repo: 'example/none' }), /owner/)
})

test('Release to Prod publishes the download before moving a local mock main, and refuses to drop features', async () => {
  const at = await fixture()
  const remote = join(at.root, 'remote.git')
  const checkout = join(at.root, 'source')
  const run = (dir, ...args) =>
    execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], {
      encoding: 'utf8'
    }).trim()
  execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', remote])
  execFileSync('git', ['init', '--quiet', '-b', 'main', checkout])
  run(checkout, 'commit', '--quiet', '--allow-empty', '-m', 'first')
  const first = run(checkout, 'rev-parse', 'HEAD')
  await writeFile(join(checkout, 'orca-build-release.json'), JSON.stringify({ schema: 1, sourceCommit: first }))
  run(checkout, 'add', '.')
  run(checkout, 'commit', '--quiet', '-m', 'live')
  const live = run(checkout, 'rev-parse', 'HEAD')
  run(checkout, 'push', '--quiet', remote, `${live}:refs/heads/main`)
  run(checkout, 'commit', '--quiet', '--allow-empty', '-m', 'feature')
  const feature = run(checkout, 'rev-parse', 'HEAD')

  const compile = async (sha) => {
    const receipt = await readJson(join(at.release, 'RELEASE.json'))
    await writeFile(join(at.release, 'RELEASE.json'), JSON.stringify({ ...receipt, commit: sha }))
    return at.release
  }
  const git = gitRunner(checkout)
  const common = { git, remote, compile, workDir: at.out, mock: at.mock }
  const steps = []
  const done = await releaseToProd({ ...common, commit: feature, liveCommit: live, onStep: (step) => steps.push(step) })
  assert.deepEqual(steps, ['compiling', 'checking', 'publishing', 'done'])
  assert.equal(run(remote, 'rev-parse', 'main'), done.commit)
  // One new commit on top of the live one: the source history never reaches the public repository.
  assert.equal(run(remote, 'rev-parse', `${done.commit}^@`), live)
  assert.equal(run(remote, 'rev-parse', `${done.commit}^{tree}`), run(checkout, 'rev-parse', `${feature}^{tree}`))
  assert.throws(() => run(remote, 'cat-file', '-e', feature))
  const installed = await install({ from: at.mock, commit: done.commit, releases: join(at.root, 'build-releases') })
  assert.equal(installed.downloaded, true)

  // The next release follows on from the recorded source, and private data in the source stops it.
  await writeFile(join(checkout, 'notes.md'), `token ghp_${'a1'.repeat(18)}`)
  run(checkout, 'add', '.')
  run(checkout, 'commit', '--quiet', '-m', 'leak')
  const leak = run(checkout, 'rev-parse', 'HEAD')
  await assert.rejects(
    releaseToProd({ ...common, commit: leak, liveCommit: done.commit, compile: () => assert.fail('compiled') }),
    /private data in its source/
  )

  // Build running something the new commit does not contain must stop the release before compiling.
  run(checkout, 'checkout', '--quiet', '-b', 'side', first)
  run(checkout, 'commit', '--quiet', '--allow-empty', '-m', 'side')
  const side = run(checkout, 'rev-parse', 'HEAD')
  const never = () => assert.fail('compiled')
  await assert.rejects(releaseToProd({ ...common, commit: side, liveCommit: live, compile: never }), /features would be lost/)
  assert.equal(run(remote, 'rev-parse', 'main'), done.commit)
})

test('a commit published without a prebuilt release reports exit code 3', async () => {
  const at = await fixture()
  await assert.rejects(
    install({ from: at.mock, commit, releases: join(at.root, 'build-releases') }),
    (error) => error.exitCode === 3
  )
})

async function sourceRepo() {
  const root = await mkdtemp(join(process.env.ORCA_TASK_TEMP ?? tmpdir(), 'artifact-src-'))
  roots.push(root)
  const run = (...args) =>
    execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], {
      encoding: 'utf8'
    }).trim()
  run('init', '--quiet', '-b', 'main')
  await writeFile(join(root, 'a.txt'), 'base')
  run('add', '.')
  run('commit', '--quiet', '-m', 'released')
  return { root, run, released: run('rev-parse', 'HEAD'), git: gitRunner(root) }
}

test('folders named in the exclude list stay out of the public snapshot and are not scanned', async () => {
  const at = await sourceRepo()
  await mkdir(join(at.root, 'gate'), { recursive: true })
  await writeFile(join(at.root, 'gate/host.mjs'), `const host = '${process.env.COMPUTERNAME ?? 'unit-test-host'}.example.ts.net'`)
  await mkdir(join(at.root, dirname(EXCLUDE_LIST)), { recursive: true })
  await writeFile(join(at.root, EXCLUDE_LIST), JSON.stringify({ schema: 1, folders: ['gate/'] }))
  await writeFile(join(at.root, 'page.html'), '<p>a new Dev feature page</p>')
  at.run('add', '.')
  at.run('commit', '--quiet', '-m', 'dev')
  const sha = at.run('rev-parse', 'HEAD')
  const made = await snapshot({ git: at.git, sha, released: at.released, scratch: join(at.root, '.scratch') })
  assert.deepEqual(made.excluded, ['gate/'])
  const files = at.run('ls-tree', '-r', '--name-only', made.commit).split('\n')
  assert.ok(files.includes('page.html') && files.includes(EXCLUDE_LIST))
  assert.ok(!files.some((file) => file.startsWith('gate/')))
  assert.equal(at.run('rev-parse', `${made.commit}^`), at.released)
  assert.match(at.run('log', '-1', '--format=%B', made.commit), new RegExp(`Orca-Source: ${sha}`))
  assert.ok(!existsSync(join(at.root, '.scratch', 'snapshot.index')))
})

test('a refusal names the rule and path but never the secret, and an invalid exclude list stops the release', async () => {
  const at = await sourceRepo()
  const secret = `ghp_${'q7'.repeat(18)}`
  await writeFile(join(at.root, 'notes.md'), `key ${secret}`)
  at.run('add', '.')
  at.run('commit', '--quiet', '-m', 'leak')
  const sha = at.run('rev-parse', 'HEAD')
  await assert.rejects(snapshot({ git: at.git, sha, released: at.released, scratch: join(at.root, '.s') }), (error) => {
    assert.ok(error instanceof ReleaseRefused)
    assert.match(error.details[0], /GitHub token in notes\.md/)
    assert.ok(!error.message.includes(secret) && !error.details[0].includes(secret))
    return true
  })
  await mkdir(join(at.root, dirname(EXCLUDE_LIST)), { recursive: true })
  await writeFile(join(at.root, EXCLUDE_LIST), JSON.stringify({ schema: 1, folders: ['../outside/'] }))
  at.run('rm', '--quiet', '--cached', 'notes.md')
  at.run('add', '.')
  at.run('commit', '--quiet', '-m', 'bad list')
  await assert.rejects(
    snapshot({ git: at.git, sha: at.run('rev-parse', 'HEAD'), released: at.released, scratch: join(at.root, '.s') }),
    /not valid/
  )
})
