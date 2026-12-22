// The prebuilt release path: compile once, pack, publish to a local folder, and let Update
// download, check, install and roll back it.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { waitForMemory } from './private-build.mjs'
import { git, mockCommit, useMockRemote } from './private-copy.mjs'

const assets = (paths) => join(paths.work, 'assets')

/** Turns on the download mode in the private copy, the same files and keys as the live turn-on. */
export function enableDownloads(paths, repo) {
  const from = join(repo, 'config', 'scripts', 'release')
  const support = join(paths.base, 'support')
  for (const name of readdirSync(join(from, 'artifact'))) {
    if (name.endsWith('.mjs') && !name.includes('test')) {
      copyFileSync(join(from, 'artifact', name), join(support, 'artifact', name))
    }
  }
  copyFileSync(join(from, 'operations', 'orca-windows-build-update.mjs'), join(support, 'release', 'orca-windows-build-update.mjs'))
  const file = join(support, 'release', 'browser-update.config.json')
  const config = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  config.artifactCli = join(support, 'artifact', 'release-artifact-cli.mjs')
  config.artifactSource = assets(paths)
  writeFileSync(file, JSON.stringify(config, null, 2))
}

export async function provePrebuiltRelease({ paths, build, step, expect, from, packed, minFree = 0 }) {
  const releaseDir = (commit) => join(paths.base, 'build-releases', commit.slice(0, 8))
  const releaseOf = (commit) => JSON.parse(readFileSync(join(releaseDir(commit), 'RELEASE.json'), 'utf8').replace(/^\uFEFF/, ''))
  const cli = join(paths.base, 'support', 'artifact', 'release-artifact-cli.mjs')
  const node = join(paths.base, 'tools', 'node-v24.22.3-win-x64', 'node.exe')
  const artifact = (...args) => execFileSync(node, [cli, ...args], { stdio: 'pipe' }).toString().trim()
  const marker = (label) => (text) => text.replace('</title>', ` [${label}]</title>`)
  const offerMock = (commit) => {
    useMockRemote(paths)
    git(paths.mock, ['update-ref', 'refs/heads/main', commit])
    // Test releases branch off each other, so the last fetched one must be forgotten.
    git(paths.checkout, ['update-ref', '-d', 'refs/remotes/origin/orca-build-release'])
  }
  // `packed` names a release an earlier, kept run already published into the copy.
  const prebuilt = packed ?? mockCommit(paths, from, 'src/renderer/web-index.html', marker('prebuilt'), 'update proof: prebuilt release')
  const fromSha = releaseOf(from).hashes.webIndexSha256

  if (!packed) await step('Compile and pack a prebuilt release', () => {
    git(paths.checkout, ['fetch', '--quiet', paths.mock, prebuilt])
    const result = build.stage(prebuilt)
    expect(result.code === 0, result.text.slice(-600))
    artifact('pack', '--release', releaseDir(prebuilt), '--out', join(paths.work, 'packed'))
    artifact('publish', '--dir', join(paths.work, 'packed'), '--commit', prebuilt, '--mock', assets(paths))
    rmSync(releaseDir(prebuilt), { recursive: true, force: true })
    return `${prebuilt.slice(0, 8)} published to a local folder and removed from build-releases`
  })
  const manifest = JSON.parse(readFileSync(join(assets(paths), `build-${prebuilt.slice(0, 8)}`, `orca-build-${prebuilt}.json`), 'utf8'))
  const sha = manifest.files.find((file) => file.path === 'out/web/web-index.html').sha256
  offerMock(prebuilt)

  await step('A damaged download is refused', async () => {
    const folder = join(assets(paths), `build-${prebuilt.slice(0, 8)}`)
    const archive = join(folder, readdirSync(folder).find((name) => name.endsWith('.pack.gz')))
    const original = readFileSync(archive)
    const damaged = Buffer.from(original)
    damaged[damaged.length >> 1] ^= 0xff
    writeFileSync(archive, damaged)
    try {
      const state = await build.apply(prebuilt)
      expect(state.phase === 'failed' && state.current === from, 'The damaged release was not refused')
      expect(state.served?.sha256 === fromSha, 'The running version changed')
      return 'refused, previous version still served'
    } finally {
      writeFileSync(archive, original)
    }
  })

  await step('Update downloads and installs the prebuilt release', async () => {
    const state = await build.apply(prebuilt)
    expect(state.phase === 'idle' && state.served?.sha256 === sha, state.message)
    expect(releaseOf(prebuilt).tool === 'release-artifact', 'It was compiled instead of downloaded')
    return `served, server unreachable ${state.downSeconds}s`
  })

  await step('Rollback from the downloaded release, then forward again', async () => {
    const back = build.rollback()
    expect(back.code === 0 && (await build.served())?.sha256 === fromSha, back.text.slice(-600))
    const state = await build.apply(prebuilt)
    expect(state.phase === 'idle' && state.served?.sha256 === sha, state.message)
    return 'both directions served the right page'
  })

  // Downloading needs little memory; only this compile is heavy.
  await waitForMemory(minFree)
  await step('Compile on top of a downloaded release', async () => {
    expect(!existsSync(join(releaseDir(prebuilt), '.git')), 'The downloaded release has a .git folder')
    const next = mockCommit(paths, prebuilt, 'src/renderer/web-index.html', marker('after'), 'update proof: compiled after download')
    offerMock(next)
    const state = await build.apply(next)
    expect(state.phase === 'idle' && state.current === next, state.message)
    return `${next.slice(0, 8)} compiled and served`
  })
}
