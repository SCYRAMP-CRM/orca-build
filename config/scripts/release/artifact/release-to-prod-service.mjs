// The local service behind Dev's "Release to Prod" button. Same front door rules as the Build update service:
// loopback only, the signed-in owner only. Usage: node release-to-prod-service.mjs <config.json>
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ReleaseRefused } from './release-artifact-scan.mjs'
import { readJson } from './release-artifact.mjs'
import { checkReleasable, gitRunner, releaseToProd, SOURCE_LINE, stageCompiler } from './release-to-prod.mjs'

const endpoint = '/orca-release'
const busyPhases = new Set(['compiling', 'checking', 'publishing'])

async function main(configFile) {
  const config = await readJson(configFile)
  const { root, checkout, remote, repo, gitExe, ghExe, powershellExe, bootstrapConfig, port, ownerLogin, workDir } = config
  if (
    ![root, checkout, gitExe, ghExe, powershellExe, bootstrapConfig, workDir].every(
      (path) => typeof path === 'string' && isAbsolute(path)
    ) ||
    !Number.isInteger(port) ||
    typeof remote !== 'string' ||
    typeof repo !== 'string' ||
    !String(ownerLogin).includes('@')
  ) {
    throw new Error('Invalid release service configuration')
  }
  // The test folder replaces the GitHub release, so it can never be combined with the real repository.
  if (config.testAssetsDir !== undefined && (!isAbsolute(config.testAssetsDir) || /github\.com/i.test(remote))) {
    throw new Error('Invalid release service configuration')
  }
  const { evaluateRequest, loadConfig } = await import(
    pathToFileURL(join(root, 'support', 'bootstrap', 'orca-connect.mjs')).href
  )
  const trusted = {
    ...loadConfig(bootstrapConfig),
    paths: [endpoint],
    requireIdentityHeader: true,
    allowLogins: [ownerLogin.toLowerCase()]
  }
  const git = gitRunner(checkout, { gitExe, ghExe })
  const compile = stageCompiler({
    powershellExe,
    updateScript: join(root, 'support', 'release', 'update-build.ps1'),
    checkout,
    releasesDir: join(root, 'build-releases')
  })
  const live = async () => {
    const file = join(root, 'build-current', 'RELEASE.json')
    return existsSync(file) ? (await readJson(file)).commit : null
  }

  let phase = 'idle'
  let message
  // The Dev commit the message is about, so an old result is not shown against newer work.
  let about

  async function status() {
    const source = await git('rev-parse', 'HEAD')
    const current = await live()
    // Only committed work is released; say so when the tree the owner sees holds more.
    const uncommitted = (await git('status', '--porcelain', '--untracked-files=normal'))
      .split('\n')
      .filter(Boolean).length
    let blocked
    let released = null
    if (!busyPhases.has(phase)) {
      try {
        const checked = await checkReleasable({ git, commit: source, remote, liveCommit: current })
        const line = SOURCE_LINE.exec(await git('log', '-1', '--format=%B', checked.released))
        released = line?.[1] ?? checked.released
      } catch (error) {
        // git failures carry a command line; only this flow's own sentences are shown.
        blocked = error instanceof ReleaseRefused ? error.message : 'Could not check the release repository.'
      }
    }
    const stale = about !== source && !busyPhases.has(phase)
    return {
      source,
      live: current,
      released,
      uncommitted,
      phase: stale ? 'idle' : phase,
      message: stale ? undefined : message,
      blocked
    }
  }

  const stamp = (text) => console.log(`${new Date().toISOString()} ${text}`)

  async function release(commit) {
    const started = Date.now()
    let stepStarted = started
    try {
      stamp(`release ${commit.slice(0, 8)} started`)
      await releaseToProd({
        git,
        commit,
        remote,
        repo,
        ghExe,
        // Test setups only: a local folder stands in for the GitHub release (the config key is never set live).
        mock: config.testAssetsDir,
        // The laptop package is part of every release; only a config that says false (an old Build without a laptop) leaves it out.
        laptop: config.laptop !== false,
        liveCommit: await live(),
        compile,
        workDir: join(workDir, commit.slice(0, 8)),
        denyFile: config.denyFile,
        ownerApproved: commit,
        onStep: (step) => {
          stamp(`step ${phase} took ${Math.round((Date.now() - stepStarted) / 1000)}s; now ${step}`)
          stepStarted = Date.now()
          phase = step
        }
      })
      stamp(`last step took ${Math.round((Date.now() - stepStarted) / 1000)}s; release took ${Math.round((Date.now() - started) / 1000)}s`)
      phase = 'done'
      message = 'Released. Press Update in Build.'
    } catch (error) {
      console.error('Release to Prod failed', error.message, error.stderr ?? '')
      // A refusal names rules and paths only, so it can be shown; other errors stay in the log.
      message =
        error instanceof ReleaseRefused
          ? `Not released: ${error.details?.[0] ?? error.message.split('\n')[0]}. Build was not changed.`
          : `The release stopped while ${phase}. Build was not changed. See the release log.`
      phase = 'failed'
    }
  }

  const server = createServer(async (req, res) => {
    const send = (code, value) => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      res.end(JSON.stringify(value))
    }
    try {
      const [path, query] = (req.url ?? '').split('?')
      const permission = evaluateRequest({ method: req.method, headers: req.headers, rawHeaders: req.rawHeaders, url: path }, trusted)
      if (!permission.ok) {
        return send(permission.status, { message: 'Release unavailable' })
      }
      req.resume()
      const params = new URLSearchParams(query)
      if (params.get('action') === 'release') {
        const commit = params.get('commit')
        // The click names the commit the owner was shown; anything newer needs another click.
        if (busyPhases.has(phase) || commit !== (await git('rev-parse', 'HEAD'))) {
          return send(409, { message: 'Dev changed or a release is running. Check again.' })
        }
        // The first minute is the private-data check of the source; the screen says so.
        phase = 'checking'
        message = undefined
        about = commit
        void release(commit)
      } else if (params.get('action') !== 'status') {
        return send(400, { message: 'Invalid request' })
      }
      send(200, await status())
    } catch (error) {
      console.error('Release request failed', error.message)
      if (!res.headersSent) {
        send(500, { message: 'Release request failed' })
      }
    }
  })
  server.requestTimeout = 15_000
  server.listen(port, '127.0.0.1', () => console.log(`Orca release service listening on 127.0.0.1:${port}`))
}

main(process.argv[2]).catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
