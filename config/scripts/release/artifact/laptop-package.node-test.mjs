// Run with: node --test config/scripts/release/artifact/laptop-package.node-test.mjs
// Local mock repository and local folders only: nothing here reaches GitHub.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { assertLaptopCommit, buildLaptopPackage, LAPTOP_SCRIPTS } from './laptop-package.mjs'
import { install } from './release-artifact-cli.mjs'
import { webTreeHash } from './release-artifact.mjs'
import { gitRunner, releaseToProd } from './release-to-prod.mjs'

const sha = (value) => createHash('sha256').update(value).digest('hex')
const roots = []
after(() => Promise.all(roots.map((root) => rm(root, { recursive: true, force: true }))))

const runtime = 'pretend node runtime'
const digest = sha(runtime)
const baseFiles = (mark) => ({
  'out/web/web-index.html': `<html>${mark}</html>`,
  'out/web/assets/app.js': `app ${mark}`,
  'out/web/assets/crlf.txt': 'a\r\nb\r\n',
  'out/mobile-web/index.html': 'mobile only on the PC',
  'out/orcad/orcad-server.js': `server ${mark}`,
  'out/orcad/.runtime-node': digest,
  'out/orcad/.server-target': 'win32-x64',
  'out/orcad/.version': `0.1.0+${mark}`,
  'out/orcad/node_modules/x/index.js': 'module',
  [`out/runtimes/node-${digest}/node.exe`]: runtime,
  [`out/runtimes/node-${'b'.repeat(64)}/node.exe`]: 'an old runtime that is not in use',
  'out/orcad-prebuilds/manifest.json': '{}',
  'orca-build-release.json': '{"schema":1}'
})

async function writeRelease(dir, files, commit) {
  const web = Object.entries(files)
    .filter(([path]) => path.startsWith('out/web/'))
    .map(([path, value]) => ({ path, sha256: sha(value) }))
  const all = {
    ...files,
    'RELEASE.json': JSON.stringify({
      commit,
      builtAtUtc: '2026-12-29T00:00:00Z',
      backend: { status: 'built' },
      hashes: { webTreeSha256: webTreeHash(web).sha256 }
    })
  }
  for (const [path, value] of Object.entries(all)) {
    await mkdir(dirname(join(dir, path)), { recursive: true })
    await writeFile(join(dir, path), value)
  }
}

async function setup(extraSource = {}) {
  const root = await mkdtemp(join(process.env.ORCA_TASK_TEMP ?? tmpdir(), 'laptop-'))
  roots.push(root)
  const remote = join(root, 'remote.git')
  const checkout = join(root, 'source')
  const run = (dir, ...args) =>
    execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { encoding: 'utf8' }).trim()
  execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', remote])
  execFileSync('git', ['init', '--quiet', '-b', 'main', checkout])
  run(checkout, 'config', 'core.autocrlf', 'true') // the package bytes must not be touched by line-ending rules
  run(checkout, 'commit', '--quiet', '--allow-empty', '-m', 'first')
  const first = run(checkout, 'rev-parse', 'HEAD')
  await writeFile(join(checkout, 'orca-build-release.json'), JSON.stringify({ schema: 1, sourceCommit: first }))
  await writeFile(join(checkout, '.gitignore'), 'out/\n')
  await mkdir(join(checkout, 'laptop/out/orcad'), { recursive: true })
  for (const name of LAPTOP_SCRIPTS) {
    await writeFile(join(checkout, 'laptop', name), `launcher ${name}\r\nline two\r\n`)
  }
  await writeFile(join(checkout, 'laptop/out/orcad/stale.js'), 'the 20 December package')
  await writeFile(join(checkout, 'laptop/RELEASE.json'), '{"sourceCommit":"old"}')
  for (const [path, value] of Object.entries(extraSource)) {
    await mkdir(dirname(join(checkout, path)), { recursive: true })
    await writeFile(join(checkout, path), value)
  }
  run(checkout, 'add', '-A', '-f', '.')
  run(checkout, 'commit', '--quiet', '-m', 'live')
  const live = run(checkout, 'rev-parse', 'HEAD')
  run(checkout, 'push', '--quiet', remote, `${live}:refs/heads/main`)
  await writeFile(join(checkout, 'feature.txt'), 'new work')
  // The source tree's own copy of the laptop folder moves on too (an old package that Dev still holds).
  await writeFile(join(checkout, 'laptop/out/orcad/dev-stale.js'), 'the old package in the source tree')
  run(checkout, 'add', '-A', '-f', '.')
  run(checkout, 'commit', '--quiet', '-m', 'feature')
  const feature = run(checkout, 'rev-parse', 'HEAD')
  const release = join(root, 'release')
  const compiled = []
  // The "compile": the same folder for the first and second call, or whatever `tweak` makes of the second.
  const compile = (tweak) => async (commit) => {
    compiled.push(commit)
    const files = baseFiles('one')
    // The real compile embeds the commit it was made from (the bundled-skill install command names it).
    files['out/web/assets/app.js'] = `app one sourceCommit:'${commit}'`
    if (tweak) {
      tweak(files)
    }
    await rm(release, { recursive: true, force: true })
    await writeRelease(release, files, commit)
    return release
  }
  return { root, remote, checkout, run, live, feature, release, compile, compiled, git: gitRunner(checkout), out: join(root, 'packed'), mock: join(root, 'assets') }
}

test('the package holds the launcher inputs only, sorted, with the hashes and the platform the updater reads', async () => {
  const at = await setup()
  await writeRelease(at.release, baseFiles('one'), 'a'.repeat(40))
  const pkg = await buildLaptopPackage({ releaseDir: at.release, source: 'c'.repeat(40) })
  const paths = pkg.files.map((file) => file.path)
  assert.deepEqual(paths, [...paths].sort())
  assert.ok(paths.includes(`out/runtimes/node-${digest}/node.exe`))
  assert.ok(!paths.some((path) => path.includes('mobile-web') || path.includes('prebuilds') || path.includes('b'.repeat(64))))
  assert.match(pkg.sums, new RegExp(`^${sha('server one')}  out/orcad/orcad-server\\.js$`, 'm'))
  const release = JSON.parse(pkg.releaseJson)
  assert.equal(release.platform, 'win32-x64')
  assert.equal(release.sourceCommit, 'c'.repeat(40))
  assert.equal(release.fileCount, paths.length)
  assert.equal(release.filesSha256, sha(pkg.sums))
  assert.equal(release.orcadVersion, '0.1.0+one')
})

test('a compile without a runtime, with a wrong runtime or with a secret makes no package', async () => {
  const at = await setup()
  const files = baseFiles('one')
  delete files[`out/runtimes/node-${digest}/node.exe`]
  await writeRelease(at.release, files, 'a'.repeat(40))
  await assert.rejects(buildLaptopPackage({ releaseDir: at.release, source: 'c'.repeat(40) }), /needs out\/runtimes/)
  const wrong = { ...baseFiles('one'), [`out/runtimes/node-${digest}/node.exe`]: 'something else' }
  await rm(at.release, { recursive: true, force: true })
  await writeRelease(at.release, wrong, 'a'.repeat(40))
  await assert.rejects(buildLaptopPackage({ releaseDir: at.release, source: 'c'.repeat(40) }), /does not match its marker/)
  const secret = { ...baseFiles('one'), 'out/web/assets/leak.js': `const t = 'ghp_${'a1'.repeat(18)}'` }
  await rm(at.release, { recursive: true, force: true })
  await writeRelease(at.release, secret, 'a'.repeat(40))
  await assert.rejects(buildLaptopPackage({ releaseDir: at.release, source: 'c'.repeat(40) }), (error) => {
    assert.match(error.message, /not safe to publish/)
    assert.doesNotMatch(error.message, /ghp_/)
    return true
  })
})

test('the release commit holds the new laptop package byte for byte, the old one is gone, and the PC download is for that commit', async () => {
  const at = await setup()
  // A session that sets GIT_AUTHOR_* must not put its own name into the public commit.
  process.env.GIT_AUTHOR_EMAIL = 'someone@private-host.invalid'
  process.env.GIT_COMMITTER_EMAIL = 'someone@private-host.invalid'
  const steps = []
  const done = await releaseToProd({
    git: at.git, commit: at.feature, remote: at.remote, liveCommit: at.live, compile: at.compile(), workDir: at.out, mock: at.mock,
    laptop: true, onStep: (step) => steps.push(step)
  })
  assert.deepEqual(steps, ['compiling', 'checking', 'publishing', 'done'])
  // One compile only: the snapshot. The release commit is its child; both are published, so the commit the compile embeds exists.
  assert.equal(at.compiled.length, 1)
  const snapshot = at.compiled[0]
  assert.notEqual(snapshot, done.commit)
  assert.equal(at.run(at.remote, 'rev-parse', `${done.commit}^`), snapshot)
  assert.equal(at.run(at.remote, 'rev-parse', `${snapshot}^`), at.live)
  assert.equal(at.run(at.remote, 'cat-file', '-t', snapshot), 'commit')
  assert.equal(at.run(at.remote, 'rev-parse', 'main'), done.commit)
  assert.equal(at.run(at.remote, 'log', '-1', '--format=%an <%ae> %cn <%ce>', done.commit), 'Orca Release <release@users.noreply.github.com> Orca Release <release@users.noreply.github.com>')
  delete process.env.GIT_AUTHOR_EMAIL
  delete process.env.GIT_COMMITTER_EMAIL
  const files = at.run(at.remote, 'ls-tree', '-r', '--name-only', done.commit, 'laptop').split('\n')
  assert.ok(!files.includes('laptop/out/orcad/stale.js'))
  assert.ok(files.includes('laptop/out/orcad/orcad-server.js'))
  assert.ok(!files.some((path) => path.includes('mobile-web')))
  const blob = (path) => execFileSync('git', ['-C', at.remote, 'cat-file', 'blob', `${done.commit}:${path}`])
  assert.equal(blob('laptop/out/orcad/orcad-server.js').toString(), 'server one')
  assert.equal(blob('laptop/out/web/web-index.html').toString(), '<html>one</html>')
  // Launcher scripts stay exactly as the source commit has them; package files are never changed by line-ending rules.
  assert.equal(blob('laptop/Start.ps1').toString(), at.run(at.checkout, 'show', `${at.feature}:laptop/Start.ps1`, '--no-textconv') + '\n')
  assert.equal(blob('laptop/out/web/assets/crlf.txt').toString(), 'a\r\nb\r\n')
  const release = JSON.parse(blob('laptop/RELEASE.json').toString())
  assert.equal(release.sourceCommit, at.feature)
  assert.equal(release.fileCount, files.filter((path) => path.startsWith('laptop/out/')).length)
  assert.equal(done.laptop.files, release.fileCount)
  for (const line of blob('laptop/SHA256SUMS').toString().trim().split('\n')) {
    const [hash, path] = line.split('  ')
    assert.equal(sha(blob(`laptop/${path}`)), hash, path)
  }
  // The PC still gets its own download, named for the same commit.
  const installed = await install({ from: at.mock, commit: done.commit, releases: join(at.root, 'build-releases') })
  assert.equal(installed.downloaded, true)
  // The laptop web file embeds the snapshot commit, which is on GitHub as the parent.
  assert.match(blob('laptop/out/web/assets/app.js').toString(), new RegExp(`sourceCommit:'${snapshot}'`))
  // The step changed nothing outside laptop/ against the snapshot.
  assert.deepEqual(at.run(at.remote, 'diff', '--name-only', snapshot, done.commit).split('\n').filter((p) => !p.startsWith('laptop/')), [])
  // The old laptop folder of the source tree never comes back in the snapshot (it carries main's).
  const inSnapshot = at.run(at.remote, 'ls-tree', '-r', '--name-only', snapshot, 'laptop')
  assert.ok(inSnapshot.includes('laptop/out/orcad/stale.js') && !inSnapshot.includes('dev-stale.js'))
})

test('a laptop package that is not the Build the PC downloads stops the release before anything is published', async () => {
  const at = await setup()
  const before = at.run(at.remote, 'rev-parse', 'main')
  await assert.rejects(
    releaseToProd({
      git: at.git, commit: at.feature, remote: at.remote, liveCommit: at.live, workDir: at.out, mock: at.mock, compile: at.compile(),
      // A packer that reads another folder (an old compile): its files are not the ones in the PC download.
      laptop: {
        build: async (args) => {
          const other = join(at.root, 'other-release')
          await rm(other, { recursive: true, force: true })
          await writeRelease(other, { ...baseFiles('one'), 'out/orcad/orcad-server.js': 'server of another compile' }, 'a'.repeat(40))
          return buildLaptopPackage({ ...args, releaseDir: other })
        }
      }
    }),
    /not the Build the PC got/
  )
  assert.equal(at.run(at.remote, 'rev-parse', 'main'), before)
  assert.equal(at.run(at.remote, 'tag', '-l'), '')
  assert.equal(existsSync(at.mock), false)
})

test('a source without the laptop launcher is refused before any compile', async () => {
  const at = await setup()
  at.run(at.checkout, 'rm', '--quiet', 'laptop/update-git.mjs')
  at.run(at.checkout, 'commit', '--quiet', '-m', 'no updater')
  const head = at.run(at.checkout, 'rev-parse', 'HEAD')
  await assert.rejects(
    releaseToProd({
      git: at.git, commit: head, remote: at.remote, liveCommit: at.live, workDir: at.out, mock: at.mock, laptop: true,
      compile: () => assert.fail('compiled')
    }),
    /laptop launcher file laptop\/update-git\.mjs/
  )
})

test('a laptop package with a secret in it stops the release and the message never shows the value', async () => {
  const at = await setup()
  await assert.rejects(
    releaseToProd({
      git: at.git, commit: at.feature, remote: at.remote, liveCommit: at.live, workDir: at.out, mock: at.mock, laptop: true,
      compile: async (commit) => {
        const files = { ...baseFiles('one'), 'out/web/assets/leak.js': `x = "AKIA${'A1'.repeat(8)}"` }
        await rm(at.release, { recursive: true, force: true })
        await writeRelease(at.release, files, commit)
        return at.release
      }
    }),
    (error) => {
      assert.match(error.message, /not safe to publish/i)
      assert.doesNotMatch(error.message, /AKIAA1/)
      return true
    }
  )
  assert.equal(at.run(at.remote, 'tag', '-l'), '')
})

test('with the laptop step off the release is the plain snapshot, as before', async () => {
  const at = await setup()
  const done = await releaseToProd({
    git: at.git, commit: at.feature, remote: at.remote, liveCommit: at.live, compile: at.compile(), workDir: at.out, mock: at.mock
  })
  assert.equal(at.compiled.length, 1)
  assert.equal(at.run(at.remote, 'rev-parse', `${done.commit}^{tree}`), at.run(at.checkout, 'rev-parse', `${at.feature}^{tree}`))
  assert.equal(done.laptop, undefined)
  assert.ok((await readFile(join(at.checkout, 'laptop/RELEASE.json'), 'utf8')).includes('old'))
})

test('a laptop package made from another source commit stops the release before a tag, a download or main', async () => {
  const at = await setup()
  const before = at.run(at.remote, 'rev-parse', 'main')
  await assert.rejects(
    releaseToProd({
      git: at.git, commit: at.feature, remote: at.remote, liveCommit: at.live, workDir: at.out, mock: at.mock, compile: at.compile(),
      // A packer that was given the wrong source (an old checkout, a stale folder): what it writes names the wrong commit.
      laptop: { build: (args) => buildLaptopPackage({ ...args, source: at.live }) }
    }),
    /laptop package is made from source .*not from the release's source/
  )
  assert.equal(at.run(at.remote, 'rev-parse', 'main'), before)
  assert.equal(at.run(at.remote, 'tag', '-l'), '')
  assert.equal(existsSync(at.mock), false)
  // Only one compile happened: the check runs before the commit is compiled again.
  assert.equal(at.compiled.length, 1)
})

test('the laptop step may change nothing outside laptop/, and the commit must name the release source', async () => {
  const at = await setup()
  const done = await releaseToProd({
    git: at.git, commit: at.feature, remote: at.remote, liveCommit: at.live, compile: at.compile(), workDir: at.out, mock: at.mock, laptop: true
  })
  const snapshot = at.compiled[0]
  await assertLaptopCommit({ git: at.git, commit: done.commit, snapshot, source: at.feature })
  await assert.rejects(assertLaptopCommit({ git: at.git, commit: done.commit, snapshot, source: at.live }), /does not name the source commit/)
  // A commit that also changes a source file is refused.
  at.run(at.checkout, 'fetch', '--quiet', at.remote, done.commit)
  at.run(at.checkout, 'checkout', '--quiet', '--detach', done.commit)
  await writeFile(join(at.checkout, 'feature.txt'), 'changed by the laptop step')
  at.run(at.checkout, 'commit', '--quiet', '-am', `x\n\nOrca-Source: ${at.feature}`)
  const tampered = at.run(at.checkout, 'rev-parse', 'HEAD')
  await assert.rejects(assertLaptopCommit({ git: at.git, commit: tampered, snapshot: done.commit, source: at.feature }), /outside laptop\/ \(1, first: feature\.txt\)/)
})

test('the laptop launcher tells the server it is the Build flavour', async () => {
  const text = await readFile(join(import.meta.dirname, '../../../../laptop/laptop-supervisor.mjs'), 'utf8')
  assert.match(text, /ORCA_APP_FLAVOR: 'build'/)
})
