// Builds a disposable copy of the installed Windows Build that cannot reach the live one:
// own folders, ports, profile, package store and a local mock of the release remote.
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { basename, dirname, join } from 'node:path'

const repositoryUrl = 'https://github.com/SCYRAMP-CRM/orca-build.git'
const supportFiles = [
  'orca-win.ps1',
  'stage-env.ps1',
  'serve-web-only.mjs',
  'env.d/python.ps1',
  'shared-switch/spawn-detached.mjs',
  'bootstrap/orca-connect.mjs',
  'bootstrap/config-build.json',
  'release/update-build.ps1',
  'release/orca-windows-build-update.mjs',
  'release/browser-update.config.json',
  'release/browser-update.start.json'
]
const rewritten = [
  'orca-win.ps1',
  'stage-env.ps1',
  'release/update-build.ps1',
  'release/browser-update.config.json',
  'release/browser-update.start.json',
  'bootstrap/config-build.json'
]

export function findOrcaRoot(from) {
  for (let dir = from; dirname(dir) !== dir; dir = dirname(dir)) {
    if (existsSync(join(dir, 'orca-build', 'app', 'build-current'))) {
      return dir
    }
  }
  throw new Error('No folder above this script holds orca-build\\app; pass --orca-root')
}

export const git = (repo, args, env) =>
  execFileSync('git', ['-C', repo, ...args], {
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env },
    // A whole source tree listing is several MiB.
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe']
  })
    .toString()
    .trim()

export function copyTree(from, to, excludeDirs = []) {
  const args = [from, to, '/E', '/XJ', '/MT:32', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/R:1', '/W:1']
  if (excludeDirs.length > 0) {
    args.push('/XD', ...excludeDirs)
  }
  try {
    execFileSync('robocopy.exe', args, { stdio: 'ignore' })
  } catch (error) {
    // Robocopy uses 1 to 7 for success with details.
    if (!(error.status < 8)) {
      throw new Error(`Copy failed (robocopy ${error.status}): ${from}`)
    }
  }
}

const forms = (from, to) => [
  [from.replaceAll('\\', '\\\\'), to.replaceAll('\\', '\\\\')],
  [from, to],
  [from.replaceAll('\\', '/'), to.replaceAll('\\', '/')]
]

export function layout(orcaRoot, name) {
  const testRoot = join(orcaRoot, 'orca-dev', 'Testing Environment')
  const work = join(testRoot, name)
  return {
    orcaRoot,
    name,
    testRoot,
    work,
    live: join(orcaRoot, 'orca-build', 'app'),
    base: join(work, 'a'),
    data: join(work, 'data'),
    checkout: join(work, 'main'),
    mock: join(work, 'mock.git'),
    profile: join(work, 'profile'),
    temp: join(work, 't')
  }
}

/** Copies the installed app and rewrites every live path and port in the copy. */
export function createCopy(paths, options) {
  const { orcaRoot, live, base, work, name } = paths
  const support = join(base, 'support')
  if (existsSync(work)) {
    removeCopy(paths)
  }
  for (const dir of [paths.data, paths.profile, paths.temp, join(paths.profile, 'AppData', 'Roaming'), join(paths.profile, 'AppData', 'Local'), join(support, 'run'), join(support, 'artifact')]) {
    mkdirSync(dir, { recursive: true })
  }
  writeFileSync(join(paths.data, 'SYNTHETIC.txt'), 'synthetic profile, no live data\n')

  copyTree(join(live, 'tools'), join(base, 'tools'))
  for (const file of supportFiles) {
    cpSync(join(live, 'support', file), join(support, file), { recursive: true })
  }
  if (options.updater) {
    for (const file of readdirSync(options.updater)) {
      if (/\.(mjs|ps1)$/.test(file)) {
        cpSync(join(options.updater, file), join(support, 'release', file))
      }
    }
  }
  if (options.patch) {
    execFileSync('git', ['-c', 'core.autocrlf=false', 'apply', '--verbose', options.patch], {
      cwd: base,
      env: { ...process.env, GIT_CEILING_DIRECTORIES: work },
      stdio: 'pipe'
    })
  }

  const installedDir = realpathSync(join(live, 'build-current'))
  const releaseId = basename(installedDir)
  const releaseDir = join(base, 'build-releases', releaseId)
  copyTree(installedDir, releaseDir, [join(installedDir, 'node_modules'), join(installedDir, 'mobile', 'node_modules')])
  if (options.noSeedGit) {
    rmSync(join(releaseDir, '.git'), { recursive: true, force: true })
  }
  writeFileSync(
    join(base, 'build-releases', 'STATE.json'),
    JSON.stringify({ schema: 1, current: releaseId, previous: null, updatedUtc: new Date().toISOString(), history: [] })
  )
  execFileSync('cmd.exe', ['/c', 'mklink', '/J', join(base, 'build-current'), releaseDir], { stdio: 'ignore' })

  // Store links point at absolute paths, so they are left out and pnpm recreates them.
  const store = join(orcaRoot, 'local-cache', 'OrcaBrowserWin', 'build-store')
  copyTree(store, join(work, 'c', 'build-store'), [join(store, 'v11', 'links'), join(store, 'v11', 'projects')])
  // pnpm's package metadata; without it every install asks the registry about every package.
  const metadata = join(process.env.LOCALAPPDATA, 'pnpm-cache')
  if (existsSync(metadata)) {
    copyTree(metadata, join(paths.profile, 'AppData', 'Local', 'pnpm-cache'))
  }

  const ports = { [16787]: options.port, [16793]: options.port + 1, [16789]: options.port + 2, [16788]: options.port + 3 }
  const liveHost = JSON.parse(readFileSync(join(support, 'bootstrap', 'config-build.json'), 'utf8')).allowedHost.split(':')[0]
  const pairs = [
    // Short folder names keep package paths as far under the Windows 260 character limit as the live ones.
    ["'local-cache\\OrcaBrowserWin'", `'${name}\\c'`],
    ["'local-cache\\Temp'", `'${name}\\t'`],
    ...forms(join(orcaRoot, 'orca-build', 'app'), base),
    ...forms(join(orcaRoot, 'orca-build', 'main'), paths.checkout),
    ...forms(join(orcaRoot, 'orca-build', 'data'), paths.data),
    ...forms(join(orcaRoot, 'local-cache', 'Temp'), paths.temp),
    ...Object.entries(ports).map(([from, to]) => [from, String(to)]),
    [liveHost, 'update-proof.example.ts.net']
  ]
  for (const file of rewritten) {
    const full = join(support, file)
    let text = readFileSync(full, 'utf8')
    for (const [from, to] of pairs) {
      text = text.replaceAll(from, to)
    }
    writeFileSync(full, text)
    const livePaths = forms(join(orcaRoot, 'orca-build'), '').concat(forms(join(orcaRoot, 'local-cache'), ''))
    const leftover = text
      .split('\n')
      .filter((line) => !/^\s*(#|\/\/)/.test(line))
      .filter((line) => livePaths.some(([from]) => line.includes(from)) || /\b(16787|16793)\b/.test(line))
    if (leftover.length > 0) {
      throw new Error(`Refusing to continue: ${file} still refers to the live install: ${leftover[0].trim()}`)
    }
  }
  // The update service starts with a short allowlist of variables; extra ones must be named in its start file.
  const startFile = join(support, 'release', 'browser-update.start.json')
  const start = JSON.parse(readFileSync(startFile, 'utf8').replace(/^\uFEFF/, ''))
  Object.assign(start.env, options.updaterEnv)
  writeFileSync(startFile, JSON.stringify(start, null, 2))
  writeFileSync(join(support, 'run', 'profiles.json'), '{ "schema": 1, "profiles": { "build": "data" } }\n')

  const liveMain = join(orcaRoot, 'orca-build', 'main')
  // A file copy of the git folder keeps the live checkout's settings (it is a partial clone).
  copyTree(join(liveMain, '.git'), join(paths.checkout, '.git'), [join(liveMain, '.git', 'worktrees')])
  execFileSync('git', ['clone', '--local', '--no-hardlinks', '--bare', '--quiet', options.source ?? liveMain, paths.mock], { stdio: 'pipe' })
  if (!options.fromGithub) {
    useMockRemote(paths)
    // The live checkout may have fetched a newer release; a test release is not its descendant.
    git(paths.checkout, ['update-ref', '-d', 'refs/remotes/origin/orca-build-release'])
  }

  const installed = JSON.parse(readFileSync(join(releaseDir, 'RELEASE.json'), 'utf8').replace(/^\uFEFF/, '')).commit
  return { releaseId, installed }
}

/** From now on every fetch of the release repository reads the local mock instead. */
export function useMockRemote(paths) {
  git(paths.checkout, ['remote', 'set-url', 'origin', paths.mock])
  git(paths.checkout, ['config', `url.${paths.mock}.insteadOf`, repositoryUrl])
}

/** Adds a commit on top of `parent` in the mock remote, changing one file, without a working tree. */
export function mockCommit(paths, parent, file, change, message) {
  const env = {
    GIT_INDEX_FILE: join(paths.work, 'mock.index'),
    GIT_AUTHOR_NAME: 'update-proof',
    GIT_AUTHOR_EMAIL: 'update-proof@test.local',
    GIT_COMMITTER_NAME: 'update-proof',
    GIT_COMMITTER_EMAIL: 'update-proof@test.local'
  }
  git(paths.mock, ['read-tree', parent], env)
  const before = execFileSync('git', ['-C', paths.mock, 'cat-file', 'blob', `${parent}:${file}`]).toString()
  const after = change(before)
  if (after === before) {
    throw new Error(`The test change did not alter ${file}`)
  }
  const blob = execFileSync('git', ['-C', paths.mock, 'hash-object', '-w', '--stdin'], { input: after }).toString().trim()
  git(paths.mock, ['update-index', '--cacheinfo', `100644,${blob},${file}`], env)
  const tree = git(paths.mock, ['write-tree'], env)
  return git(paths.mock, ['commit-tree', tree, '-p', parent, '-m', message], env)
}

export function removeCopy({ work, testRoot, base }) {
  if (!work.startsWith(`${testRoot}\\`) || work === testRoot) {
    throw new Error(`Refusing to delete outside the testing folder: ${work}`)
  }
  // Removing the junction itself first; its target is never walked.
  if (existsSync(join(base, 'build-current'))) {
    execFileSync('cmd.exe', ['/c', 'rmdir', join(base, 'build-current')], { stdio: 'ignore' })
  }
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
