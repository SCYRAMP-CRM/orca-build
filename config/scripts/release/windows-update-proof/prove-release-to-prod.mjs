#!/usr/bin/env node
// Proves the whole Release to Prod flow on a disposable copy of the installed Build, with a LOCAL mock of orca-build:
//   node config/scripts/release/windows-update-proof/prove-release-to-prod.mjs --commit <Dev commit> [--name r2p --port 17971]
// It calls the same route the Dev button calls (/orca-release on the release service), then lets the copy's Build
// press Update. Nothing is published anywhere: the "remote" is a bare folder inside the copy, and the release
// service refuses to start with a test folder next to a github.com remote.
// Options: --released <commit>   the commit the mock main starts at (default: the newest orca-build commit the Dev source has,
//                                 given as an ancestor of --commit; pass the commit GitHub main is at)
//          --min-free <GiB>      wait for this much free memory before each compile (default 12)
//          --patch <file>        a candidate change to the installed update-build.ps1, applied to the copy only
//          --resume              continue in the copy a failed run kept, after its release step has finished
//          --keep                keep the copy after a pass
import { spawn } from 'node:child_process'
import { execFileSync } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { basename, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { enableDownloads, provePrebuiltRelease } from './prebuilt-release-steps.mjs'
import { createBuild, istTime, privateEnv, waitForMemory, watchMemory } from './private-build.mjs'
import { createCopy, findOrcaRoot, git, layout, mockCommit, removeCopy, useMockRemote } from './private-copy.mjs'

const { values } = parseArgs({
  options: {
    commit: { type: 'string' },
    released: { type: 'string' },
    source: { type: 'string' },
    patch: { type: 'string' },
    name: { type: 'string', default: 'r2p' },
    port: { type: 'string', default: '17971' },
    'min-free': { type: 'string', default: '12' },
    'orca-root': { type: 'string' },
    keep: { type: 'boolean', default: false },
    resume: { type: 'boolean', default: false }
  }
})
if (!/^[a-f0-9]{40}$/.test(values.commit ?? '') || !/^[a-f0-9]{40}$/.test(values.released ?? '')) {
  throw new Error('Pass --commit <full Dev commit> and --released <full commit the mock main starts at>')
}
const port = Number(values.port)
const releasePort = port + 4
const orcaRoot = values['orca-root'] ? resolve(values['orca-root']) : findOrcaRoot(import.meta.dirname)
if (!/^[a-z0-9-]{1,8}$/.test(values.name) || !(port >= 17000 && port <= 18980)) {
  throw new Error('--name must be 1 to 8 lower case characters and --port 17000 to 18980')
}
const paths = layout(orcaRoot, values.name)
const devSource = values.source ? resolve(values.source) : join(orcaRoot, 'orca-dev', 'worktrees', 'desktop-dev')
const dev = join(paths.work, 'dev')
const assets = join(paths.work, 'assets')
const logDir = join(paths.work, 'logs')
const serviceLog = join(logDir, 'release-service.log')
const results = []
const started = Date.now()
const minFree = Number(values['min-free'])
const expect = (condition, message) => {
  if (!condition) {
    throw new Error(message)
  }
}
const portFree = (candidate) =>
  new Promise((done) => {
    const server = createServer()
    server.once('error', () => done(false))
    server.listen(candidate, '127.0.0.1', () => server.close(() => done(true)))
  })
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

function liveState() {
  const listening = execFileSync('netstat.exe', ['-ano', '-p', 'TCP']).toString()
  const pid = (livePort) => new RegExp(`127\\.0\\.0\\.1:${livePort}\\s+\\S+\\s+LISTENING\\s+(\\d+)`).exec(listening)?.[1] ?? 'none'
  return [
    basename(realpathSync(join(paths.live, 'build-current'))),
    readFileSync(join(paths.live, 'build-releases', 'STATE.json'), 'utf8').replace(/\s/g, ''),
    pid(16787),
    pid(16789),
    pid(16793)
  ].join('|')
}

async function step(name, run) {
  const from = Date.now()
  console.log(`${istTime()} START ${name}`)
  try {
    const detail = await run()
    const seconds = Math.round((Date.now() - from) / 1000)
    results.push({ ok: true, name, seconds, at: istTime(), detail })
    console.log(`${istTime()} PASS  ${name} (${seconds}s) ${detail}`)
  } catch (error) {
    results.push({ ok: false, name, seconds: Math.round((Date.now() - from) / 1000), at: istTime(), detail: error.message })
    console.log(`${istTime()} FAIL  ${name}: ${error.message}`)
    throw error
  }
}

const jsonFile = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))

/** The same request the Dev button sends (through the connector, which adds the signed-in identity header). */
function buttonRequest(service, query, { login = service.login, host = service.host } = {}) {
  return new Promise((resolveRequest, reject) => {
    const headers = { host, origin: `https://${host}`, 'content-type': 'application/json', 'content-length': '2' }
    if (login) {
      headers['tailscale-user-login'] = login
    }
    const req = request({ host: '127.0.0.1', port: releasePort, path: `/orca-release?${query}`, method: 'POST', headers }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString()
        resolveRequest({ status: res.statusCode, body: text.startsWith('{') ? JSON.parse(text) : text })
      })
    })
    req.on('error', reject)
    req.setTimeout(30_000, () => req.destroy(new Error('timeout')))
    req.end('{}')
  })
}

async function main() {
  for (const candidate of [port, port + 1, port + 2, port + 3, releasePort]) {
    expect(await portFree(candidate), `Port ${candidate} is in use; pass --port`)
  }
  const liveBefore = liveState()
  const build = createBuild(paths, port, {
    // Update-side builds run with the npm registry unreachable, as a computer without a connection would.
    NODE_OPTIONS: `--require "${join(import.meta.dirname, 'block-registry.cjs').replaceAll('\\', '/')}"`
  })
  const stopMemory = watchMemory()
  let copy
  let installed
  let service = null
  let child = null
  let snapshotCommit
  const remoteMain = () => git(paths.mock, ['rev-parse', 'refs/heads/main'])
  try {
    if (values.resume) {
      const releaseId = basename(realpathSync(join(paths.base, 'build-current')))
      installed = jsonFile(join(paths.base, 'build-releases', releaseId, 'RELEASE.json')).commit
      copy = { releaseId, installed }
      console.log(`Resuming in the kept copy: installed ${releaseId}`)
    } else {
      await step('Private copy of the installed Build, with downloads turned on', () => {
        copy = createCopy(paths, {
          port,
          patch: values.patch && resolve(values.patch),
          updaterEnv: { NODE_OPTIONS: `--require "${join(import.meta.dirname, 'block-registry.cjs').replaceAll('\\', '/')}"` }
        })
        installed = copy.installed
        // A private clone of the Dev source at the chosen commit: the release service reads and compiles from it.
        mkdirSync(logDir, { recursive: true })
        execFileSync('git', ['clone', '--local', '--no-checkout', '--quiet', devSource, dev], { stdio: 'pipe' })
        git(dev, ['checkout', '--quiet', '-b', 'proof', values.commit])
        enableDownloads(paths, dev)
        // The mock of orca-build: only Build's history up to `released`, never any Dev commit.
        rmSync(paths.mock, { recursive: true, force: true })
        execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', paths.mock], { stdio: 'pipe' })
        git(dev, ['push', '--quiet', paths.mock, `${values.released}:refs/heads/main`])
        useMockRemote(paths)
        git(paths.checkout, ['update-ref', '-d', 'refs/remotes/origin/orca-build-release'])
        expect(git(paths.mock, ['rev-list', '--count', 'main']) !== '0', 'The mock remote is empty')
        expect(git(dev, ['merge-base', '--is-ancestor', installed, values.released]) === '', 'The installed Build is not in the mock history')
        return `installed ${copy.releaseId}, mock main ${values.released.slice(0, 8)}, Dev ${values.commit.slice(0, 8)}`
      })
    }

    await step('Start the copy of Build', async () => {
      const result = build.start()
      expect(result.code === 0, result.text.slice(-600))
      expect((await build.served()) !== null, 'The copy does not answer')
      return `port ${port}`
    })

    // The synthetic names stand in for the owner's private names, which the real deny file lists.
    const live = jsonFile(join(paths.live, 'support', 'bootstrap', 'config-build.json'))
    const updateConfig = jsonFile(join(paths.base, 'support', 'release', 'browser-update.config.json'))
    const denyFile = join(paths.work, 'deny.txt')
    const realUpdate = jsonFile(join(paths.live, 'support', 'release', 'browser-update.config.json'))
    writeFileSync(
      denyFile,
      `${[realUpdate.ownerLogin, String(live.allowedHost).replace(/^[^.]+\./, '')].filter((line) => line && line.length > 4).join('\n')}\n`
    )
    const hostName = jsonFile(join(paths.base, 'support', 'bootstrap', 'config-build.json')).allowedHost
    service = { login: 'proof-owner@example.invalid', host: hostName }

    if (!values.resume) {
      await step('Start the release service (same code the button talks to)', async () => {
        const config = {
          root: paths.base,
          checkout: dev,
          remote: paths.mock,
          repo: 'proof/orca-build',
          gitExe: 'C:\\Program Files\\Git\\cmd\\git.exe',
          ghExe: updateConfig.ghExe,
          powershellExe: updateConfig.powershellExe,
          bootstrapConfig: join(paths.base, 'support', 'bootstrap', 'config-build.json'),
          workDir: join(paths.work, 'release-to-prod'),
          denyFile,
          ownerLogin: service.login,
          port: releasePort,
          testAssetsDir: assets
        }
        const configFile = join(paths.work, 'release-to-prod.config.json')
        writeFileSync(configFile, JSON.stringify(config, null, 2))
        const node = join(paths.base, 'tools', 'node-v24.22.3-win-x64', 'node.exe')
        const fd = openSync(serviceLog, 'w')
        child = spawn(node, [join(dev, 'config', 'scripts', 'release', 'artifact', 'release-to-prod-service.mjs'), configFile], {
          env: privateEnv(paths, {}),
          stdio: ['ignore', fd, fd],
          windowsHide: true
        })
        closeSync(fd)
        console.log(`  release service pid ${child.pid}`)
        for (let attempt = 0; attempt < 40 && !readFileSync(serviceLog, 'utf8').includes('listening'); attempt += 1) {
          await sleep(250)
        }
        expect(readFileSync(serviceLog, 'utf8').includes('listening'), readFileSync(serviceLog, 'utf8').slice(-400))
        return `port ${releasePort}`
      })

      await step('Button: status shows the Dev revision as ready, nothing uncommitted hidden', async () => {
        const { status, body } = await buttonRequest(service, 'action=status')
        expect(status === 200, `status answered ${status}`)
        expect(body.source === values.commit && !body.blocked && body.released === values.released, JSON.stringify(body))
        return `source ${body.source.slice(0, 8)}, released ${body.released.slice(0, 8)}, live ${body.live?.slice(0, 8)}, phase ${body.phase}`
      })

      await step('Button: refused without the owner, with a wrong owner and with an old commit', async () => {
        const none = await buttonRequest(service, `action=release&commit=${values.commit}`, { login: '' })
        const wrong = await buttonRequest(service, `action=release&commit=${values.commit}`, { login: 'someone@example.invalid' })
        const old = await buttonRequest(service, `action=release&commit=${values.released}`)
        const bad = await buttonRequest(service, 'action=nothing')
        expect(none.status >= 400 && wrong.status === 403, `no identity ${none.status}, wrong owner ${wrong.status}`)
        expect(old.status === 409 && bad.status === 400, `old commit ${old.status}, invalid action ${bad.status}`)
        expect(remoteMain() === values.released, 'The mock remote changed')
        return `no identity ${none.status}, wrong owner ${wrong.status}, old commit ${old.status}, invalid ${bad.status}; remote unchanged`
      })

      await waitForMemory(minFree)
      let phases = []
      await step('Button: click Release to Prod, follow it to the end', async () => {
        const first = await buttonRequest(service, `action=release&commit=${values.commit}`)
        expect(first.status === 200 && first.body.phase === 'checking', JSON.stringify(first.body))
        let last = ''
        const t0 = Date.now()
        for (;;) {
          await sleep(3000)
          const { body } = await buttonRequest(service, 'action=status')
          if (body.phase !== last) {
            phases.push({ phase: body.phase, at: Math.round((Date.now() - t0) / 1000) })
            last = body.phase
          }
          if (body.phase === 'done' || body.phase === 'failed') {
            expect(body.phase === 'done', body.message ?? 'failed')
            expect(body.released === values.commit, `released says ${body.released}`)
            break
          }
          expect(Date.now() - t0 < 60 * 60_000, 'The release did not finish within an hour')
        }
        return phases.map((p) => `${p.phase}@${p.at}s`).join(' ')
      })
      const stamps = readFileSync(serviceLog, 'utf8').split('\n').filter((line) => /step |release /.test(line))
      console.log(stamps.map((line) => `  log: ${line.replace(/^\S+T(\S+)Z /, '$1 ')}`).join('\n'))
    }

    await step('The mock orca-build holds one snapshot commit and no Dev history', () => {
      snapshotCommit = remoteMain()
      expect(snapshotCommit !== values.released, 'main did not move')
      const parents = git(paths.mock, ['rev-list', '--parents', '-n', '1', snapshotCommit]).split(' ')
      expect(parents.length === 2 && parents[1] === values.released, `snapshot parents: ${parents.length - 1}`)
      const message = git(paths.mock, ['log', '-1', '--format=%B', snapshotCommit])
      expect(message.includes(`Orca-Source: ${values.commit}`), 'The snapshot does not record its Dev source')
      let leaked = true
      try {
        git(paths.mock, ['cat-file', '-e', values.commit])
      } catch {
        leaked = false
      }
      expect(!leaked, 'The Dev commit itself reached the remote')
      const count = Number(git(paths.mock, ['rev-list', '--count', 'main']))
      const expected = Number(git(dev, ['rev-list', '--count', values.released])) + 1
      expect(count === expected, `remote has ${count} commits, expected ${expected}: Dev history leaked`)
      expect(git(paths.mock, ['rev-parse', `refs/tags/build-${snapshotCommit.slice(0, 8)}^{commit}`]) === snapshotCommit, 'The release tag is missing')
      const files = git(paths.mock, ['ls-tree', '-r', '--name-only', snapshotCommit]).split('\n')
      const has = (path) => files.includes(path)
      expect(has('src/renderer/src/web/routes/shubham-features.html'), 'The Features page is not in the snapshot')
      expect(files.some((f) => f.startsWith('src/renderer/src/web/routes/moving-parts')), 'Moving Parts is not in the snapshot')
      for (const page of ['src/renderer/src/web/routes/WebCrm.tsx', 'src/renderer/src/web/routes/SamCrmApp.tsx', 'src/renderer/src/web/routes/CrmBrowserGuard.tsx']) {
        expect(has(page), `${page} is not in the snapshot`)
      }
      expect(!files.some((f) => f.startsWith('config/scripts/browser-crm-gate/')), 'The Dev connector scripts are in the public snapshot')
      return `parent ${values.released.slice(0, 8)}, ${count} commits, ${files.length} files, tag present`
    })

    await step('Published download: manifest and pack are in the mock release folder', () => {
      const folder = join(assets, `build-${snapshotCommit.slice(0, 8)}`)
      const names = readdirSync(folder)
      expect(names.some((n) => n.endsWith('.pack.gz')) && names.some((n) => n.startsWith('orca-build-') && n.endsWith('.json')), names.join(','))
      const manifest = jsonFile(join(folder, names.find((n) => n.endsWith('.json'))))
      const mib = (manifest.archive.size / 1048576).toFixed(0)
      const names2 = new Set(manifest.files.map((f) => f.path))
      expect(names2.has('out/web/web-index.html') && [...names2].some((p) => p.startsWith('out/orcad/')), 'The manifest is missing core files')
      return `${manifest.files.length} files, ${mib} MiB pack`
    })

    const releaseDir = join(paths.base, 'build-releases', snapshotCommit.slice(0, 8))
    const web = (dir) => jsonFile(join(paths.base, 'build-releases', dir, 'RELEASE.json')).hashes.webIndexSha256
    const current = () => basename(realpathSync(join(paths.base, 'build-current')))
    const installedWeb = web(copy.releaseId)

    await step('Build: Update sees the release and switches to it (compiled on this PC, so nothing to download or build)', async () => {
      const state = await build.apply(snapshotCommit)
      expect(state.phase === 'idle' && state.current === snapshotCommit, state.message)
      expect(state.served?.sha256 === web(snapshotCommit.slice(0, 8)), 'The served page is not the new release')
      expect(state.served.sha256 !== installedWeb, 'The page did not change')
      return `served, server unreachable ${state.downSeconds}s`
    })

    await step('Rollback to the installed Build', async () => {
      const back = build.rollback()
      expect(back.code === 0 && current() === copy.releaseId && (await build.served())?.sha256 === installedWeb, back.text.slice(-500))
      return `${copy.releaseId} served again`
    })

    await step('A release that cannot start is put back automatically', async () => {
      const server = join(releaseDir, 'out', 'orcad', 'orcad-server.js')
      renameSync(server, `${server}.keep`)
      writeFileSync(server, 'process.exit(1)\n')
      try {
        const state = await build.apply(snapshotCommit)
        expect(state.phase === 'failed' && state.current === installed, 'The failed switch was not reported or not restored')
        expect(state.served?.sha256 === installedWeb, 'The previous release is not served')
        return 'reported as failed, previous release still served'
      } finally {
        rmSync(server, { force: true })
        renameSync(`${server}.keep`, server)
      }
    })

    // The same state a second computer starts from: the release exists only as a download.
    rmSync(releaseDir, { recursive: true, force: true })
    await provePrebuiltRelease({ paths, build, step, expect, from: installed, packed: snapshotCommit, minFree })

    await step('Dev stays level: merge -s ours of the release commit, then a later hotfix on orca-build merges cleanly', () => {
      git(dev, ['fetch', '--quiet', paths.mock, `refs/tags/build-${snapshotCommit.slice(0, 8)}:refs/proof/snapshot`])
      const merge = (args) => git(dev, ['-c', 'user.name=proof', '-c', 'user.email=proof@example.invalid', ...args])
      // A hotfix made straight on orca-build: one commit on top of the snapshot, changing a line in a file Dev also changed.
      // The line is one Dev changed since the last release, so Build's old history and Dev disagree about it.
      const file = 'src/renderer/src/web/routes/WebBuildButton.tsx'
      const line = "import { ReleaseToProdButton } from './ReleaseToProdButton'"
      const hotfix = mockCommit(paths, snapshotCommit, file, (text) => text.replace(line, `${line} // hotfix`), 'hotfix on orca-build')
      git(dev, ['fetch', '--quiet', paths.mock, hotfix])
      // Control: without the one-line merge, a hotfix is merged against Build's old history.
      let control = 'merged cleanly'
      git(dev, ['checkout', '--quiet', '-b', 'control', values.commit])
      try {
        merge(['merge', '--no-edit', hotfix])
      } catch {
        control = 'stopped with conflicts'
        merge(['merge', '--abort'])
      }
      git(dev, ['checkout', '--quiet', 'proof'])
      merge(['merge', '--no-edit', '-s', 'ours', snapshotCommit])
      expect(git(dev, ['merge-base', '--is-ancestor', snapshotCommit, 'HEAD']) === '', 'The release commit is not in Dev history')
      expect(git(dev, ['rev-parse', 'HEAD^{tree}']) === git(dev, ['rev-parse', `${values.commit}^{tree}`]), 'The merge changed Dev files')
      merge(['merge', '--no-edit', hotfix])
      expect(readFileSync(join(dev, file), 'utf8').includes('// hotfix'), 'The hotfix did not arrive')
      return `after the one-line merge the hotfix merged cleanly and arrived; without it the same hotfix ${control}`
    })
  } catch {
    // The failing step is recorded; the report and cleanup still run.
  } finally {
    const peak = stopMemory()
    if (child) {
      // Only the service this script started, by the handle it was given.
      child.kill()
      console.log(`stopped release service pid ${child.pid}`)
    }
    if (copy) {
      build.stop()
    }
    const untouched = liveState() === liveBefore
    results.push({ ok: untouched, name: 'Live Build and Dev unchanged', seconds: 0, at: istTime(), detail: untouched ? 'same release, state file and processes' : 'CHANGED during the run' })
    const passed = results.every((result) => result.ok)
    const report = [
      `Release to Prod proof ${passed ? 'PASSED' : 'FAILED'} at ${istTime()} IST after ${Math.round((Date.now() - started) / 1000)}s`,
      ...results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.at} ${String(r.seconds).padStart(4)}s  ${r.name}: ${r.detail}`),
      `Peak memory: ${peak}`
    ].join('\n')
    console.log(`\n${report}`)
    writeFileSync(join(paths.testRoot, `release-to-prod-proof-${values.name}.txt`), `${report}\n`)
    if (existsSync(serviceLog)) {
      writeFileSync(join(paths.testRoot, `release-to-prod-proof-${values.name}-service.log`), readFileSync(serviceLog, 'utf8'))
    }
    if (copy && passed && !values.keep) {
      removeCopy(paths)
      console.log('Private copy removed.')
    } else if (existsSync(paths.work)) {
      console.log(`Private copy kept at ${paths.work}`)
    }
    process.exitCode = passed ? 0 : 1
  }
}

await main()
