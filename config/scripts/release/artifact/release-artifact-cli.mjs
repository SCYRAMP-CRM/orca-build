#!/usr/bin/env node
// pack --release <dir> --out <dir> [--deny <file>]
// publish --dir <packed dir> --commit <sha> (--mock <dir> | --repo <owner/name> --owner-approved <sha>)
// install --from <url or folder> --commit <sha> --releases <build-releases dir>
// verify --release <installed dir>
import { execFile } from 'node:child_process'
import { createWriteStream, existsSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import { parseArgs, promisify } from 'node:util'
import { describeFindings, localPrivateNames, ReleaseRefused, scanFiles } from './release-artifact-scan.mjs'
import {
  collectInputs,
  installRelease,
  manifestName,
  packRelease,
  readJson,
  releaseTag,
  sha256File,
  validateManifest,
  verifyRelease
} from './release-artifact.mjs'

const exec = promisify(execFile)
const COMMIT = /^[a-f0-9]{40}$/

async function denyList(file) {
  return file ? (await readFile(file, 'utf8')).split(/\r?\n/).filter(Boolean) : []
}

export async function pack({ release, out, deny }) {
  const releaseDir = resolve(release)
  const { files } = await collectInputs(releaseDir)
  const findings = await scanFiles(files, localPrivateNames(await denyList(deny)))
  if (findings.length) {
    const lines = findings.slice(0, 40).map((f) => `  ${f.rule}: ${f.path} @${f.offset ?? '-'}`)
    throw new ReleaseRefused(`Not safe to publish (${findings.length} findings):\n${lines.join('\n')}`, [describeFindings(findings)])
  }
  return packRelease({ releaseDir, outDir: resolve(out) })
}

export async function publish({ dir, commit, mock, repo, ownerApproved, ghExe = 'gh' }) {
  const manifest = await readJson(join(dir, manifestName(commit)))
  validateManifest(manifest, commit)
  const archive = join(dir, manifest.archive.name)
  if ((await sha256File(archive)) !== manifest.archive.sha256) {
    throw new Error('The packed release changed after it was checked')
  }
  const assets = [join(dir, manifestName(commit)), archive]
  if (mock) {
    const target = join(mock, releaseTag(commit))
    await mkdir(target, { recursive: true })
    for (const asset of assets) {
      await copyFile(asset, join(target, basename(asset)))
    }
    return target
  }
  // Only the owner's Release to Prod click (or explicit yes) passes the exact commit here.
  if (!repo || ownerApproved !== commit) {
    throw new Error('Publishing to GitHub needs the owner’s approval for this exact commit')
  }
  await exec(ghExe, [
    'release',
    'create',
    releaseTag(commit),
    ...assets,
    '--repo',
    repo,
    '--target',
    commit,
    '--title',
    `Build ${commit.slice(0, 8)}`,
    '--notes',
    `Prebuilt Windows release of ${commit}`
  ])
  return `${repo} ${releaseTag(commit)}`
}

/** Exit code 3: this commit was published without a prebuilt release, so the caller may compile instead. */
export class NoPrebuiltRelease extends Error {
  exitCode = 3
}

async function fetchTo(from, tag, name, target) {
  if (!/^https?:\/\//.test(from)) {
    if (!existsSync(join(from, tag, name))) {
      throw new NoPrebuiltRelease(`No prebuilt release: ${tag}/${name}`)
    }
    await copyFile(join(from, tag, name), target)
    return
  }
  const response = await fetch(`${from.replace(/\/$/, '')}/${tag}/${name}`, {
    signal: AbortSignal.timeout(20 * 60_000)
  })
  if (response.status === 404) {
    throw new NoPrebuiltRelease(`No prebuilt release: ${tag}/${name}`)
  }
  if (!response.ok) {
    throw new Error(`Download failed (${response.status}): ${name}`)
  }
  await pipeline(Readable.fromWeb(response.body), createWriteStream(target))
}

/** Leaves an existing finished folder for this commit alone, so Update only has to switch to it. */
export async function install({ from, commit, releases }) {
  if (!COMMIT.test(commit)) {
    throw new Error('A full commit is required')
  }
  const releasesDir = resolve(releases)
  const existing = join(releasesDir, commit.slice(0, 8))
  if (existsSync(join(existing, 'RELEASE.json'))) {
    if ((await readJson(join(existing, 'RELEASE.json'))).commit !== commit) {
      throw new Error('A different release already uses this folder name')
    }
    return { releaseDir: existing, downloaded: false }
  }
  await mkdir(releasesDir, { recursive: true })
  const work = await mkdtemp(join(releasesDir, '.download-'))
  try {
    const tag = releaseTag(commit)
    const manifestFile = join(work, manifestName(commit))
    await fetchTo(from, tag, manifestName(commit), manifestFile)
    const manifest = await readJson(manifestFile)
    validateManifest(manifest, commit)
    const archive = join(work, manifest.archive.name)
    await fetchTo(from, tag, manifest.archive.name, archive)
    return { releaseDir: await installRelease({ manifest, archive, releasesDir }), downloaded: true }
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

async function main([command, ...rest]) {
  const names = ['release', 'out', 'deny', 'dir', 'commit', 'mock', 'repo', 'owner-approved', 'from', 'releases']
  const { values } = parseArgs({
    args: rest,
    options: Object.fromEntries(names.map((name) => [name, { type: 'string' }]))
  })
  if (command === 'pack') {
    const { manifest, manifestFile } = await pack(values)
    console.log(`RESULT=packed commit=${manifest.commit} files=${manifest.files.length} bytes=${manifest.archive.size} manifest=${manifestFile}`)
  } else if (command === 'publish') {
    const where = await publish({ ...values, ownerApproved: values['owner-approved'] })
    console.log(`RESULT=published ${where}`)
  } else if (command === 'install') {
    const { releaseDir, downloaded } = await install(values)
    console.log(`RESULT=installed downloaded=${downloaded} dir=${releaseDir}`)
  } else if (command === 'verify') {
    const releaseDir = resolve(values.release)
    await verifyRelease({ releaseDir, manifest: await readJson(join(releaseDir, 'release-manifest.json')) })
    console.log('RESULT=verified')
  } else {
    throw new Error('Use: pack | publish | install | verify')
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message)
    process.exitCode = error.exitCode ?? 1
  })
}
