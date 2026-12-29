// The Windows laptop package: laptop/out of the public repository, made from the SAME compile the PC gets.
// A laptop is a git checkout of orca-build. Its Update button fast-forwards that checkout and restarts from laptop/out,
// so the files of the new Build must be committed together with the release (see laptop/update-git.mjs).
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { manifestName, validateManifest } from './release-artifact.mjs'
import { describeFindings, localPrivateNames, ReleaseRefused, scanFiles } from './release-artifact-scan.mjs'

export const LAPTOP_DIR = 'laptop'
/** Scripts of the launcher: they come from the source tree and are never generated. */
export const LAPTOP_SCRIPTS = ['Start.cmd', 'Start.ps1', 'laptop-supervisor.mjs', 'update-broker.mjs', 'update-git.mjs']
/** What of a compiled release the laptop runs. Everything else (mobile web copies, prebuilds, caches) stays on the PC. */
export const LAPTOP_INPUTS = ['orcad', 'web', 'runtimes']
const DIGEST = /^[a-f0-9]{64}$/
const COMMIT = /^[a-f0-9]{40}$/

export const sha256Bytes = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function sha256Path(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk)
  }
  return hash.digest('hex')
}

async function walk(root, rel, files) {
  for (const entry of await readdir(join(root, rel), { withFileTypes: true })) {
    const path = `${rel}/${entry.name}`
    const info = await lstat(join(root, path))
    if (info.isSymbolicLink()) {
      // A junction in a compiled folder would copy files from somewhere else into the public repository.
      throw new ReleaseRefused(`The laptop package cannot hold a link: ${path}`)
    }
    if (info.isDirectory()) {
      await walk(root, path, files)
    } else if (info.isFile()) {
      files.push({ path, source: join(root, path), size: info.size })
    }
  }
}

/** Every file the laptop needs, as `out/...` paths of a compiled release folder, with the checks the launcher makes. */
export async function collectLaptopFiles(releaseDir) {
  const compiled = []
  for (const name of LAPTOP_INPUTS) {
    const before = compiled.length
    await walk(releaseDir, `out/${name}`, compiled).catch((error) => {
      if (error.code === 'ENOENT') {
        throw new ReleaseRefused(`The laptop package needs out/${name}, which the compile did not make`)
      }
      throw error
    })
    if (compiled.length === before) {
      throw new ReleaseRefused(`The laptop package needs out/${name}, which is empty`)
    }
  }
  const digest = (await readFile(join(releaseDir, 'out/orcad/.runtime-node'), 'utf8').catch(() => '')).trim()
  if (!DIGEST.test(digest)) {
    throw new ReleaseRefused('The compiled Build has no valid runtime marker (out/orcad/.runtime-node)')
  }
  // Only the runtime the marker names: Start.ps1 refuses a node.exe whose hash differs from it.
  const runtimeDir = `out/runtimes/node-${digest}/`
  const files = compiled.filter((file) => !file.path.startsWith('out/runtimes/') || file.path.startsWith(runtimeDir))
  for (const must of ['out/orcad/orcad-server.js', 'out/orcad/.version', 'out/orcad/.server-target', 'out/web/web-index.html', `${runtimeDir}node.exe`]) {
    if (!files.some((file) => file.path === must)) {
      throw new ReleaseRefused(`The laptop package needs ${must}`)
    }
  }
  const node = files.find((file) => file.path === `${runtimeDir}node.exe`)
  if ((await sha256Path(node.source)) !== digest) {
    throw new ReleaseRefused('The bundled Node runtime does not match its marker')
  }
  // GitHub refuses files over 100 MB; say so before anything is pushed, not at the push.
  const huge = files.find((file) => file.size >= 95 * 1024 * 1024)
  if (huge) {
    throw new ReleaseRefused(`The laptop package holds a file too large for GitHub: ${huge.path}`)
  }
  const target = (await readFile(join(releaseDir, 'out/orcad/.server-target'), 'utf8')).trim()
  if (target !== 'win32-x64') {
    throw new ReleaseRefused('The compiled Build is not for Windows x64')
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  return files
}

/**
 * Hashes the files and makes the two text files that describe the package.
 * `source` is the Dev commit the compile came from; the launcher only reads `platform` from RELEASE.json.
 */
export async function buildLaptopPackage({ releaseDir, source, deny = [] }) {
  if (!COMMIT.test(source)) {
    throw new Error('The laptop package needs the source commit')
  }
  const receipt = JSON.parse(await readFile(join(releaseDir, 'RELEASE.json'), 'utf8'))
  const files = await collectLaptopFiles(releaseDir)
  for (const file of files) {
    file.sha256 = await sha256Path(file.source)
  }
  // The compile was already searched when packed for the PC; the laptop package gets the same search as its own gate.
  const findings = await scanFiles(files, localPrivateNames(deny))
  if (findings.length) {
    const lines = findings.slice(0, 40).map((f) => `  ${f.rule}: ${f.path} @${f.offset ?? '-'}`)
    throw new ReleaseRefused(`The laptop package is not safe to publish (${findings.length} findings):\n${lines.join('\n')}`, [
      describeFindings(findings)
    ])
  }
  const sums = `${files.map((file) => `${file.sha256}  ${file.path}`).join('\n')}\n`
  const bytes = files.reduce((total, file) => total + file.size, 0)
  const release = {
    sourceRepo: 'SCYRAMP-CRM/orca-build',
    sourceCommit: source,
    platform: 'win32-x64',
    packagedAtUtc: receipt.builtAtUtc,
    fileCount: files.length,
    bytes,
    orcadVersion: (await readFile(join(releaseDir, 'out/orcad/.version'), 'utf8')).trim(),
    filesSha256: sha256Bytes(sums)
  }
  return { files, sums, releaseJson: `${JSON.stringify(release, null, 2)}\n`, release }
}

/** The launcher scripts come from the source; a source without them cannot make a laptop release (checked before any compile). */
export async function assertLaptopLaunchers({ git, tree }) {
  for (const script of LAPTOP_SCRIPTS) {
    const kind = await git('cat-file', '-t', `${tree}:${LAPTOP_DIR}/${script}`).catch(() => '')
    if (kind !== 'blob') {
      throw new ReleaseRefused(`The source has no laptop launcher file ${LAPTOP_DIR}/${script}`)
    }
  }
}

/**
 * The public tree plus the laptop package: laptop/out, laptop/SHA256SUMS and laptop/RELEASE.json are replaced, the launcher
 * scripts stay as the source has them. Returns the tree id. Refuses a source without the launcher scripts.
 */
export async function treeWithLaptop({ git, tree, pkg, scratch }) {
  await assertLaptopLaunchers({ git, tree })
  await mkdir(scratch, { recursive: true })
  const env = { GIT_INDEX_FILE: join(scratch, 'laptop.index') }
  try {
    await git.env(env, 'read-tree', tree)
    await git.env(
      env,
      'rm', '-r', '-f', '--cached', '--quiet', '--ignore-unmatch', '--',
      `${LAPTOP_DIR}/out`, `${LAPTOP_DIR}/SHA256SUMS`, `${LAPTOP_DIR}/RELEASE.json`
    )
    // Plumbing only: the repository's ignore rules (out/) and line-ending rules must not touch these bytes.
    const ids = (await git.stdin(env, pkg.files.map((file) => file.source).join('\n'), 'hash-object', '-w', '--no-filters', '--stdin-paths'))
      .split('\n')
      .filter(Boolean)
    if (ids.length !== pkg.files.length) {
      throw new Error('git stored a different number of laptop files than were sent')
    }
    const sums = await git.stdin(env, pkg.sums, 'hash-object', '-w', '--no-filters', '--stdin')
    const releaseJson = await git.stdin(env, pkg.releaseJson, 'hash-object', '-w', '--no-filters', '--stdin')
    const lines = pkg.files.map((file, index) => `100644 ${ids[index]}\t${LAPTOP_DIR}/${file.path}\0`)
    lines.push(`100644 ${sums}\t${LAPTOP_DIR}/SHA256SUMS\0`, `100644 ${releaseJson}\t${LAPTOP_DIR}/RELEASE.json\0`)
    await git.stdin(env, lines.join(''), 'update-index', '-z', '--add', '--index-info')
    return await git.env(env, 'write-tree')
  } finally {
    await rm(env.GIT_INDEX_FILE, { force: true })
  }
}

/**
 * Reads the committed laptop files back out of git and compares every one with SHA256SUMS and RELEASE.json:
 * what a laptop would check out is exactly what was packaged. Throws before anything is published.
 */
export async function verifyCommittedLaptop({ git, commit, pkg }) {
  const listed = (await git('ls-tree', '-r', '-z', '--full-tree', commit, `${LAPTOP_DIR}/out`)).split('\0').filter(Boolean)
  if (listed.length !== pkg.files.length) {
    throw new ReleaseRefused(`The release holds ${listed.length} laptop files but ${pkg.files.length} were packaged`)
  }
  const sums = await git('show', `${commit}:${LAPTOP_DIR}/SHA256SUMS`)
  if (`${sums}\n` !== pkg.sums) {
    throw new ReleaseRefused('The committed SHA256SUMS is not the packaged one')
  }
  const release = JSON.parse(await git('show', `${commit}:${LAPTOP_DIR}/RELEASE.json`))
  if (release.filesSha256 !== sha256Bytes(pkg.sums) || release.fileCount !== pkg.files.length || release.platform !== 'win32-x64') {
    throw new ReleaseRefused('The committed laptop RELEASE.json does not describe the packaged files')
  }
  const wanted = new Map(pkg.files.map((file) => [`${LAPTOP_DIR}/${file.path}`, file.sha256]))
  const blobs = new Map()
  for (const row of listed) {
    const [meta, path] = row.split('\t')
    blobs.set(meta.split(' ')[2], [...(blobs.get(meta.split(' ')[2]) ?? []), path])
  }
  const seen = new Set()
  await new Promise((resolve, reject) => {
    const child = spawn(git.exe, ['-C', git.dir, 'cat-file', '--batch'], { windowsHide: true })
    let pending = Buffer.alloc(0)
    let phase = 'header'
    let current
    let failed = false
    const fail = (error) => {
      failed = true
      child.kill()
      reject(error)
    }
    child.stderr.resume()
    child.on('error', fail)
    child.on('close', () => !failed && resolve())
    child.stdout.on('data', (data) => {
      pending = Buffer.concat([pending, data])
      while (!failed) {
        if (phase === 'header') {
          const end = pending.indexOf(10)
          if (end === -1) {
            return
          }
          const [id, type, size] = pending.subarray(0, end).toString().split(' ')
          pending = pending.subarray(end + 1)
          if (type !== 'blob') {
            fail(new Error(`The release holds an unexpected object ${id}`))
            return
          }
          current = { id, size: Number(size), got: 0, hash: createHash('sha256') }
          phase = 'body'
        } else if (phase === 'body') {
          const take = Math.min(current.size - current.got, pending.length)
          current.hash.update(pending.subarray(0, take))
          current.got += take
          pending = pending.subarray(take)
          if (current.got < current.size) {
            return
          }
          phase = 'feed'
        } else {
          if (pending.length === 0) {
            return
          }
          pending = pending.subarray(1)
          const digest = current.hash.digest('hex')
          for (const path of blobs.get(current.id) ?? []) {
            if (wanted.get(path) !== digest) {
              fail(new ReleaseRefused(`Committed laptop file differs from SHA256SUMS: ${path}`))
              return
            }
            seen.add(path)
          }
          phase = 'header'
        }
      }
    })
    child.stdin.end(`${[...blobs.keys()].join('\n')}\n`)
  })
  if (seen.size !== wanted.size) {
    throw new ReleaseRefused(`Only ${seen.size} of ${wanted.size} laptop files could be read back from the release`)
  }
}

/**
 * The laptop package and the PC download come from ONE compile, so every laptop file must be in the PC pack with the same hash.
 * (The compile of the snapshot is the only compile: it embeds the snapshot commit, which is published as the parent of the
 * release commit, so what it names exists on GitHub.)
 */
export function assertLaptopMatchesPack({ pkg, manifest }) {
  const packed = new Map(manifest.files.map((file) => [file.path, file.sha256]))
  const problems = pkg.files.filter((file) => packed.get(file.path) !== file.sha256).map((file) => file.path)
  if (problems.length) {
    throw new ReleaseRefused(
      `The laptop package is not the Build the PC got (${problems.length} files differ or are missing from the PC download, first: ${problems[0]})`
    )
  }
}

/** The PC download of the release commit is the download of the snapshot, named for the release commit (the pack never holds laptop/). */
export async function relabelPack({ dir, from, to }) {
  const manifest = JSON.parse(await readFile(join(dir, manifestName(from)), 'utf8'))
  validateManifest(manifest, from)
  const name = `orca-build-${to}.pack.gz`
  const next = { ...manifest, commit: to, archive: { ...manifest.archive, name } }
  validateManifest(next, to)
  await rename(join(dir, manifest.archive.name), join(dir, name))
  await writeFile(join(dir, manifestName(to)), JSON.stringify(next))
  await rm(join(dir, manifestName(from)), { force: true })
  return next
}

/**
 * The tree with laptop/out, SHA256SUMS and RELEASE.json as the release repository has them now, so the snapshot of a new
 * release differs from main only by real changes (the source tree still holds an old laptop folder).
 */
export async function treeWithCarriedLaptop({ git, tree, released, scratch }) {
  const keep = [`${LAPTOP_DIR}/out`, `${LAPTOP_DIR}/SHA256SUMS`, `${LAPTOP_DIR}/RELEASE.json`]
  await mkdir(scratch, { recursive: true })
  const env = { GIT_INDEX_FILE: join(scratch, 'carry.index') }
  try {
    await git.env(env, 'read-tree', tree)
    await git.env(env, 'rm', '-r', '-f', '--cached', '--quiet', '--ignore-unmatch', '--', ...keep)
    const rows = await git('ls-tree', '-r', '-z', '--full-tree', released, '--', ...keep)
    if (rows) {
      await git.stdin(env, rows, 'update-index', '-z', '--add', '--index-info')
    }
    return await git.env(env, 'write-tree')
  } finally {
    await rm(env.GIT_INDEX_FILE, { force: true })
  }
}

const SOURCE_TRAILER = /^Orca-Source: ([a-f0-9]{40})$/m

/**
 * The release commit may differ from the snapshot only inside laptop/, and the laptop package must name the very source
 * commit this release is made from (RELEASE.json and the Orca-Source line of the commit). Throws before anything is published.
 */
export async function assertLaptopCommit({ git, commit, snapshot, source }) {
  const trailer = SOURCE_TRAILER.exec(await git('log', '-1', '--format=%B', commit))?.[1]
  if (trailer !== source) {
    throw new ReleaseRefused('The release commit does not name the source commit it is made from')
  }
  let release
  try {
    release = JSON.parse(await git('show', `${commit}:${LAPTOP_DIR}/RELEASE.json`))
  } catch {
    throw new ReleaseRefused('The release has no readable laptop RELEASE.json')
  }
  if (release.sourceCommit !== source) {
    throw new ReleaseRefused(
      `The laptop package is made from source ${String(release.sourceCommit).slice(0, 8)}, not from the release's source ${source.slice(0, 8)}`
    )
  }
  const changed = (await git('diff', '--name-only', '--no-renames', '-z', snapshot, commit)).split('\0').filter(Boolean)
  const outside = changed.filter((path) => !path.startsWith(`${LAPTOP_DIR}/`))
  if (outside.length) {
    throw new ReleaseRefused(`The laptop step changed files outside laptop/ (${outside.length}, first: ${outside[0]})`)
  }
}
