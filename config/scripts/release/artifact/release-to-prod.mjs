// Release to Prod: compile once, publish the compiled release, then move orca-build main. Build's Update does the rest.
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { pack, publish } from './release-artifact-cli.mjs'
import { describeFindings, localPrivateNames, ReleaseRefused, scanFiles } from './release-artifact-scan.mjs'
import { releaseTag } from './release-artifact.mjs'
import {
  assertLaptopCommit,
  assertLaptopLaunchers,
  assertLaptopMatchesPack,
  buildLaptopPackage,
  relabelPack,
  treeWithCarriedLaptop,
  treeWithLaptop,
  verifyCommittedLaptop
} from './laptop-package.mjs'

const exec = promisify(execFile)

export function gitRunner(checkout, { gitExe = 'git', ghExe } = {}) {
  // Plain git can hang on a Windows sign-in window; hand GitHub sign-in to gh and never prompt.
  const helper = ghExe
    ? ['-c', 'credential.helper=', '-c', `credential.helper=!'${ghExe.replaceAll('\\', '/')}' auth git-credential`]
    : []
  const call = async (args, encoding, env) =>
    (
      await exec(gitExe, [...helper, '-C', checkout, ...args], {
        encoding,
        windowsHide: true,
        timeout: 10 * 60_000,
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env }
      })
    ).stdout
  const git = async (...args) => (await call(args, 'utf8')).trim()
  git.bytes = (...args) => call(args, 'buffer')
  /** Runs one git command with extra environment, such as a private index file. */
  git.env = async (env, ...args) => (await call(args, 'utf8', env)).trim()
  /** Runs one git command with text on its standard input (hash-object, update-index). */
  git.stdin = (env, input, ...args) =>
    new Promise((resolve, reject) => {
      const child = spawn(gitExe, [...helper, '-C', checkout, ...args], {
        windowsHide: true,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env }
      })
      const out = []
      const err = []
      child.stdout.on('data', (data) => out.push(data))
      child.stderr.on('data', (data) => err.push(data))
      child.on('error', reject)
      child.on('close', (code) => {
        if (code === 0) {
          resolve(Buffer.concat(out).toString('utf8').trim())
        } else {
          reject(Object.assign(new Error(`git ${args[0]} failed`), { stderr: Buffer.concat(err).toString('utf8') }))
        }
      })
      child.stdin.end(input)
    })
  git.exe = gitExe
  git.dir = checkout
  return git
}

/** Compiles with the same staging script Build already trusts; the finished folder is what gets packed. */
export function stageCompiler({ powershellExe, updateScript, checkout, releasesDir }) {
  return async (commit) => {
    await exec(
      powershellExe,
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', updateScript, '-Action', 'stage', '-Commit', commit,
        '-Source', checkout, '-Mode', 'backend', '-Backend', 'build', '-Execute'],
      { windowsHide: true, timeout: 60 * 60_000, maxBuffer: 16 * 1024 * 1024 }
    )
    const releaseDir = join(releasesDir, commit.slice(0, 8))
    if (!existsSync(join(releaseDir, 'RELEASE.json'))) {
      throw new Error('The compile finished without a release folder')
    }
    return releaseDir
  }
}

/** Who the public commits are by. Set in the environment too, because GIT_AUTHOR_* of the running session would win over -c and put this computer's name in a public commit. */
export const RELEASE_IDENTITY = {
  GIT_AUTHOR_NAME: 'Orca Release',
  GIT_AUTHOR_EMAIL: 'release@users.noreply.github.com',
  GIT_COMMITTER_NAME: 'Orca Release',
  GIT_COMMITTER_EMAIL: 'release@users.noreply.github.com'
}

export const SOURCE_LINE = /^Orca-Source: ([a-f0-9]{40})$/m

/** Refuses, before any compile, a release that Build's Update would reject or that would take features away. */
export async function checkReleasable({ git, commit, remote, liveCommit }) {
  const sha = await git('rev-parse', '--verify', '--end-of-options', `${commit}^{commit}`)
  const [released] = (await git('ls-remote', remote, 'refs/heads/main')).split(/\s+/)
  if (!released) {
    throw new ReleaseRefused('The release repository has no main branch')
  }
  // Someone else may have moved main; its commit has to be here before it can be compared.
  await git('fetch', '--quiet', '--no-tags', remote, 'refs/heads/main')
  const contains = async (older, newer) =>
    git('merge-base', '--is-ancestor', older, newer).then(
      () => true,
      () => false
    )
  if (liveCommit && !(await contains(liveCommit, released))) {
    throw new ReleaseRefused('This release cannot go out: Build runs a version that is not on GitHub main.')
  }
  // A released snapshot records the source it was made from; before the first one, main itself must be merged.
  const from = SOURCE_LINE.exec(await git('log', '-1', '--format=%B', released))?.[1] ?? released
  if (!(await contains(from, sha))) {
    throw new ReleaseRefused(`This release does not contain what is already released (${from.slice(0, 8)}). Merge it first, or features would be lost.`)
  }
  const marker = JSON.parse(await git('show', `${sha}:orca-build-release.json`))
  if (marker.schema !== 1 || !(await contains(marker.sourceCommit, released))) {
    throw new ReleaseRefused('This release has an orca-build-release.json that Build would reject.')
  }
  return { sha, released }
}

/** Where the owner-visible list of files that stay out of the public repository lives (in the released source). */
export const EXCLUDE_LIST = 'config/scripts/release/artifact/public-exclude.json'

/** Folders that are machine-specific Dev infrastructure and never go to the public repository. */
async function excludedFolders(git, sha) {
  const text = await git('show', `${sha}:${EXCLUDE_LIST}`).catch(() => '')
  if (!text) {
    return []
  }
  const list = JSON.parse(text)
  const folders = list?.folders
  if (list?.schema !== 1 || !Array.isArray(folders) || !folders.every((f) => /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*\/$/.test(f) && !f.split('/').some((part) => /^\.+$/.test(part)))) {
    throw new ReleaseRefused(`${EXCLUDE_LIST} is not valid.`)
  }
  return folders
}

/** The tree to publish: the source tree without the excluded folders. */
async function publicTree(git, sha, folders, scratch) {
  if (!folders.length) {
    return git('rev-parse', `${sha}^{tree}`)
  }
  await mkdir(scratch, { recursive: true })
  const env = { GIT_INDEX_FILE: join(scratch, 'snapshot.index') }
  try {
    await git.env(env, 'read-tree', sha)
    await git.env(env, 'rm', '-r', '--cached', '--quiet', '--ignore-unmatch', '--', ...folders)
    return await git.env(env, 'write-tree')
  } finally {
    await rm(env.GIT_INDEX_FILE, { force: true })
  }
}

/**
 * The release repository is public and Dev's is private, so Dev's history is never pushed: main gets one new commit
 * holding the source files, on top of the last release. The changed files are searched for private data first.
 * Folders named in public-exclude.json (this computer's Dev connector) are left out of that commit.
 */
export async function snapshot({ git, sha, released, denyFile, scratch, carryLaptop = false }) {
  const folders = await excludedFolders(git, sha)
  let tree = await publicTree(git, sha, folders, scratch)
  if (carryLaptop) {
    tree = await treeWithCarriedLaptop({ git, tree, released, scratch })
  }
  const changed = (await git('diff', '--name-only', '--no-renames', '--diff-filter=AM', '-z', released, tree))
    .split('\0')
    .filter(Boolean)
  const deny = denyFile ? (await readFile(denyFile, 'utf8')).split(/\r?\n/).filter(Boolean) : []
  const findings = await scanFiles(
    changed.map((path) => ({ path, read: () => git.bytes('cat-file', 'blob', `${tree}:${path}`) })),
    localPrivateNames(deny),
    { source: true }
  )
  if (findings.length) {
    const lines = findings.map((f) => `  ${f.rule}: ${f.path}`)
    throw new ReleaseRefused(`This release has private data in its source (${findings.length} findings):\n${lines.join('\n')}`, [
      describeFindings(findings)
    ])
  }
  const commit = await git.env(
    RELEASE_IDENTITY,
    '-c', 'user.name=Orca Release', '-c', 'user.email=release@users.noreply.github.com',
    'commit-tree', tree, '-p', released,
    '-m', `Release ${sha.slice(0, 8)}\n\nOrca-Source: ${sha}`
  )
  await git('update-ref', `refs/orca-releases/${commit.slice(0, 8)}`, commit)
  return { commit, files: changed.length, excluded: folders }
}

export async function releaseToProd({
  git,
  commit,
  remote,
  liveCommit,
  compile,
  workDir,
  denyFile,
  mock,
  repo,
  ghExe,
  ownerApproved,
  laptop = false,
  onStep = () => {}
}) {
  const { sha, released } = await checkReleasable({ git, commit, remote, liveCommit })
  if (!mock && ownerApproved !== sha) {
    throw new ReleaseRefused('Publishing to GitHub needs the owner’s approval for this exact commit')
  }
  const made = await snapshot({ git, sha, released, denyFile, scratch: workDir, carryLaptop: Boolean(laptop) })
  let out = made.commit
  let laptopFiles
  onStep('compiling')
  if (laptop) {
    await assertLaptopLaunchers({ git, tree: await git('rev-parse', `${out}^{tree}`) })
  }
  const releaseDir = await compile(made.commit)
  onStep('checking')
  let { manifest } = await pack({ release: releaseDir, out: workDir, deny: denyFile })
  if (manifest.commit !== made.commit) {
    throw new Error('The compiled release is for a different commit')
  }
  if (laptop) {
    // The laptop is a git checkout: its package has to be IN the commit that main moves to, and it is made from the very compile
    // the PC downloads. So the release is two commits: the snapshot (what was compiled; it embeds its own id, so it is published
    // as the parent) and one child that changes only laptop/. The PC download is the snapshot's, named for the child.
    // Any failure below stops the release before a tag, a download or main is touched.
    const deny = denyFile ? (await readFile(denyFile, 'utf8')).split(/\r?\n/).filter(Boolean) : []
    // `laptop.build` lets a test stand in for the packer; the live service passes plain true.
    const pkg = await (laptop.build ?? buildLaptopPackage)({ releaseDir, source: sha, deny })
    const tree = await treeWithLaptop({ git, tree: await git('rev-parse', `${made.commit}^{tree}`), pkg, scratch: workDir })
    out = await git.env(
      RELEASE_IDENTITY,
      '-c', 'user.name=Orca Release', '-c', 'user.email=release@users.noreply.github.com',
      'commit-tree', tree, '-p', made.commit,
      '-m', `Release ${sha.slice(0, 8)}: laptop package\n\nOrca-Source: ${sha}`
    )
    await git('update-ref', `refs/orca-releases/${out.slice(0, 8)}`, out)
    await verifyCommittedLaptop({ git, commit: out, pkg })
    await assertLaptopCommit({ git, commit: out, snapshot: made.commit, source: sha })
    assertLaptopMatchesPack({ pkg, manifest })
    manifest = await relabelPack({ dir: workDir, from: made.commit, to: out })
    laptopFiles = pkg
  }
  if (manifest.commit !== out) {
    throw new Error('The compiled release is for a different commit')
  }
  onStep('publishing')
  // The download is in place before main moves, so Build never sees a version it cannot fetch.
  await git('push', remote, `${out}:refs/tags/${releaseTag(out)}`)
  await publish({ dir: workDir, commit: out, mock, repo, ghExe, ownerApproved: ownerApproved === sha ? out : undefined })
  await git('push', remote, `${out}:refs/heads/main`)
  onStep('done')
  return {
    source: sha,
    commit: out,
    files: manifest.files.length,
    bytes: manifest.archive.size,
    excluded: made.excluded,
    changed: made.files,
    laptop: laptopFiles ? { files: laptopFiles.files.length, bytes: laptopFiles.release.bytes, orcad: laptopFiles.release.orcadVersion } : undefined
  }
}
