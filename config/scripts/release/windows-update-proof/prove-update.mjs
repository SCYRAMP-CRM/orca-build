#!/usr/bin/env node
// Proves Windows Update and rollback on a disposable copy of the installed Build, in one command:
//   node config/scripts/release/windows-update-proof/prove-update.mjs
//   node ... prove-update.mjs --release <commit> [--source <repo holding it>]   a real candidate
// Options: --patch <file> or --updater <dir>  test changed updater files
//          --from-github --release <commit>   fetch the offered release from the real GitHub (read only)
//          --artifact <repo with config/scripts/release/artifact>  also prove the prebuilt release path
//          --block-registry                   the npm registry is unreachable during the build
//          --no-seed-git                      the installed release has no .git (downloaded release)
//          --min-free <GiB>  wait for this much free memory before building
//          --port <n> (17983) --name <folder> (u) --keep --orca-root <dir>
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { enableDownloads, provePrebuiltRelease } from './prebuilt-release-steps.mjs'
import { createBuild, istTime, waitForMemory, watchMemory } from './private-build.mjs'
import { createCopy, findOrcaRoot, git, layout, mockCommit, removeCopy, useMockRemote } from './private-copy.mjs'

const { values } = parseArgs({
  options: {
    release: { type: 'string' },
    source: { type: 'string' },
    patch: { type: 'string' },
    artifact: { type: 'string' },
    updater: { type: 'string' },
    name: { type: 'string', default: 'u' },
    port: { type: 'string', default: '17983' },
    'orca-root': { type: 'string' },
    'block-registry': { type: 'boolean', default: false },
    'no-seed-git': { type: 'boolean', default: false },
    'from-github': { type: 'boolean', default: false },
    keep: { type: 'boolean', default: false },
    'min-free': { type: 'string', default: '0' }
  }
})

const port = Number(values.port)
const orcaRoot = values['orca-root'] ? resolve(values['orca-root']) : findOrcaRoot(import.meta.dirname)
if (!/^[a-z0-9-]{1,8}$/.test(values.name) || !(port >= 17000 && port <= 18990)) {
  throw new Error('--name must be 1 to 8 lower case characters and --port 17000 to 18990')
}
const paths = layout(orcaRoot, values.name)
if (values['from-github'] && !values.release) {
  throw new Error('--from-github needs --release <the commit GitHub main offers>')
}
const results = []
const started = Date.now()

const portFree = (candidate) =>
  new Promise((done) => {
    const server = createServer()
    server.once('error', () => done(false))
    server.listen(candidate, '127.0.0.1', () => server.close(() => done(true)))
  })

/** Read-only picture of the live Build, compared at the end. */
function liveState() {
  const listening = execFileSync('netstat.exe', ['-ano', '-p', 'TCP']).toString()
  const pid = (livePort) => new RegExp(`127\\.0\\.0\\.1:${livePort}\\s+\\S+\\s+LISTENING\\s+(\\d+)`).exec(listening)?.[1] ?? 'none'
  return [
    basename(realpathSync(join(paths.live, 'build-current'))),
    readFileSync(join(paths.live, 'build-releases', 'STATE.json'), 'utf8').replace(/\s/g, ''),
    pid(16787),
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

const expect = (condition, message) => {
  if (!condition) {
    throw new Error(message)
  }
}
const release = (dir) => JSON.parse(readFileSync(join(paths.base, 'build-releases', dir, 'RELEASE.json'), 'utf8'))
const current = () => basename(realpathSync(join(paths.base, 'build-current')))
const updateLog = () => join(paths.base, 'logs', 'browser-build-update.log')
const failureLine = () =>
  (existsSync(updateLog()) ? readFileSync(updateLog(), 'utf8') : '').split('\n').filter((line) => line.startsWith('[FAIL ]')).at(-1)?.trim()

async function main() {
  for (const candidate of [port, port + 1]) {
    expect(await portFree(candidate), `Port ${candidate} is in use; pass --port`)
  }
  const liveBefore = liveState()
  const extraEnv = {}
  if (values['block-registry']) {
    extraEnv.NODE_OPTIONS = `--require "${join(import.meta.dirname, 'block-registry.cjs').replaceAll('\\', '/')}"`
  }
  if (values['from-github']) {
    // gh reads its own sign-in as the live update service does; the private profile has none.
    extraEnv.GH_CONFIG_DIR = process.env.GH_CONFIG_DIR ?? join(process.env.APPDATA, 'GitHub CLI')
  }
  const build = createBuild(paths, port, extraEnv)
  const stopMemory = watchMemory()
  let copy
  let target
  let installedSha
  let targetSha
  try {
    await step('Private copy of the installed Build', () => {
      copy = createCopy(paths, {
        port,
        source: values.source && resolve(values.source),
        patch: values.patch && resolve(values.patch),
        updater: values.updater && resolve(values.updater),
        noSeedGit: values['no-seed-git'],
        updaterEnv: extraEnv,
        fromGithub: values['from-github']
      })
      if (values.artifact) {
        enableDownloads(paths, resolve(values.artifact))
      }
      return `installed ${copy.releaseId} at ${dirname(paths.base)}`
    })
    installedSha = release(copy.releaseId).hashes.webIndexSha256

    await step('Start it with its own launcher', async () => {
      const result = build.start()
      expect(result.code === 0, result.text.slice(-600))
      expect((await build.served())?.sha256 === installedSha, 'It does not serve the installed release')
      return `port ${port} serves ${copy.releaseId}`
    })

    if (values.release) {
      target = git(paths.mock, ['rev-parse', '--verify', `${values.release}^{commit}`])
      expect(target !== copy.installed, 'The candidate is already installed')
    } else {
      target = mockCommit(
        paths,
        copy.installed,
        'src/renderer/web-index.html',
        (text) => text.replace('</title>', ' [update proof]</title>'),
        'update proof: visible title change'
      )
    }
    git(paths.mock, ['update-ref', 'refs/heads/main', target])

    await waitForMemory(Number(values['min-free']))

    await step(`Update to ${target.slice(0, 8)} with the Update button`, async () => {
      const state = await build.apply(target)
      expect(state.phase === 'idle' && state.current === target, failureLine() ?? state.message)
      targetSha = release(current()).hashes.webIndexSha256
      expect(state.served?.sha256 === targetSha, 'The served page is not the new release')
      expect(values.release || targetSha !== installedSha, 'The served page did not change')
      return `served page ${targetSha === installedSha ? 'is the same in both releases' : 'changed'}, title "${state.served.title}", server unreachable ${state.downSeconds}s`
    })
    const targetDir = current()

    await step('MCP folder after install', () => {
      const hasSource = git(paths.mock, ['ls-tree', '--name-only', target, 'src/cli/mcp/orca-control']) !== ''
      if (!hasSource) {
        return 'this source has no MCP server, so none is expected'
      }
      for (const file of ['orca-control-server.js', 'orca-control-tools.json', 'README.md']) {
        expect(existsSync(join(paths.base, 'build-releases', targetDir, 'out', 'mcp', file)), `out\\mcp\\${file} is missing`)
      }
      return 'out\\mcp is complete'
    })

    await step('Rollback', async () => {
      const result = build.rollback()
      expect(result.code === 0, result.text.slice(-600))
      expect(current() === copy.releaseId && (await build.served())?.sha256 === installedSha, 'The previous release is not served')
      return `${copy.releaseId} served again`
    })

    const server = join(paths.base, 'build-releases', targetDir, 'out', 'orcad', 'orcad-server.js')
    await step('A release that cannot start is put back automatically', async () => {
      renameSync(server, `${server}.keep`)
      writeFileSync(server, 'process.exit(1)\n')
      try {
        const state = await build.apply(target)
        expect(state.phase === 'failed' && state.current === copy.installed, 'The failed switch was not reported or not restored')
        expect(state.served?.sha256 === installedSha, 'The previous release is not served')
        return 'reported as failed, previous release still served'
      } finally {
        renameSync(`${server}.keep`, server)
      }
    })

    await step('Retry after the failure', async () => {
      const state = await build.apply(target)
      expect(state.phase === 'idle' && state.served?.sha256 === targetSha, failureLine() ?? state.message)
      return `${target.slice(0, 8)} served`
    })

    await step('A release that fails to build keeps the running version', async () => {
      const broken = mockCommit(
        paths,
        target,
        'package.json',
        (text) => text.replace('"dependencies": {', '"dependencies": {\n    "update-proof-missing": "1.0.0",'),
        'update proof: broken lockfile'
      )
      git(paths.mock, ['update-ref', 'refs/heads/main', broken])
      useMockRemote(paths)
      const state = await build.apply(broken)
      expect(state.phase === 'failed' && state.current === target, 'The broken release was not refused')
      expect(state.served?.sha256 === targetSha && current() === targetDir, 'The running version changed')
      return failureLine() ?? state.message
    })

    if (values.artifact) {
      await provePrebuiltRelease({ paths, build, step, expect, from: target, minFree: Number(values['min-free']) })
    }
  } catch {
    // The failing step is already recorded; the report and cleanup still run.
  } finally {
    const peak = stopMemory()
    if (copy) {
      build.stop()
    }
    const untouched = liveState() === liveBefore
    results.push({ ok: untouched, name: 'Live Build unchanged', seconds: 0, at: istTime(), detail: untouched ? 'same release, state file and processes' : 'CHANGED during the run (check what else touched it)' })
    const passed = results.every((result) => result.ok)
    const report = [
      `Update proof ${passed ? 'PASSED' : 'FAILED'} at ${istTime()} IST after ${Math.round((Date.now() - started) / 1000)}s`,
      ...results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.at} ${String(r.seconds).padStart(4)}s  ${r.name}: ${r.detail}`),
      `Peak memory: ${peak}`
    ].join('\n')
    console.log(`\n${report}`)
    writeFileSync(join(paths.testRoot, `update-proof-${values.name}.txt`), `${report}\n`)
    // A failed run is kept for its logs.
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
