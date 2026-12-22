// Drives the private copy the way the installed Build is driven: its launcher, its update service
// (the same requests the Update button sends) and its release script for rollback.
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, openSync, readFileSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'

const powershell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export const istTime = (date = new Date()) => date.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata' })

/** The caller may be a shell of the live server: nothing that points there may reach the copy. */
export function privateEnv(paths, extra) {
  const env = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (
      !/^(ORCA_|CLAUDE|ANTHROPIC|OPENAI|GIT_|CODEX|SAD_|NODE_OPTIONS$)|TOKEN|SECRET|API_?KEY/i.test(key) &&
      !/^(userprofile|appdata|localappdata|homedrive|homepath|home|temp|tmp)$/i.test(key)
    ) {
      env[key] = value
    }
  }
  return {
    ...env,
    USERPROFILE: paths.profile,
    APPDATA: join(paths.profile, 'AppData', 'Roaming'),
    LOCALAPPDATA: join(paths.profile, 'AppData', 'Local'),
    HOMEDRIVE: paths.profile.slice(0, 2),
    HOMEPATH: paths.profile.slice(2),
    TEMP: paths.temp,
    TMP: paths.temp,
    ...extra
  }
}

export function createBuild(paths, port, extraEnv = {}) {
  const support = join(paths.base, 'support')
  const config = () => JSON.parse(readFileSync(join(support, 'release', 'browser-update.config.json'), 'utf8'))
  const host = () => JSON.parse(readFileSync(join(support, 'bootstrap', 'config-build.json'), 'utf8')).allowedHost

  function script(relative, args) {
    const log = join(paths.temp, 'script.log')
    const fd = openSync(log, 'w')
    // Output goes to a file so the detached server cannot hold this process's pipes open.
    const result = spawnSync(
      powershell,
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(support, relative), ...args],
      { env: privateEnv(paths, extraEnv), stdio: ['ignore', fd, fd], windowsHide: true, timeout: 600_000 }
    )
    closeSync(fd)
    return { code: result.status, text: readFileSync(log, 'utf8') }
  }

  const call = (path, callPort, method, headers = {}, body) =>
    new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: callPort, path, method, headers }, (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }))
      })
      req.on('error', reject)
      req.setTimeout(20_000, () => req.destroy(new Error('timeout')))
      req.end(body)
    })

  async function update(action, commit) {
    const response = await call(
      `/orca-update?action=${action}${commit ? `&commit=${commit}` : ''}`,
      port + 1,
      'POST',
      {
        host: host(),
        origin: `https://${host()}`,
        'tailscale-user-login': config().ownerLogin,
        'content-type': 'application/json',
        'content-length': '2'
      },
      '{}'
    )
    if (response.status !== 200) {
      throw new Error(`Update ${action} answered ${response.status}: ${response.body}`)
    }
    return JSON.parse(response.body)
  }

  /** What a browser would get right now, or null while nothing answers. */
  async function served() {
    try {
      const response = await call('/web-index.html', port, 'GET')
      return {
        status: response.status,
        sha256: createHash('sha256').update(response.body).digest('hex'),
        title: /<title>(.*?)<\/title>/.exec(response.body.toString())?.[1] ?? ''
      }
    } catch {
      return null
    }
  }

  /** The service repeats a check at most every 30 seconds, so ask until it sees the new release. */
  async function offer(commit) {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const state = await update('check')
      if (state.latest === commit) {
        return state
      }
      await sleep(4000)
    }
    throw new Error(`The update service never offered ${commit.slice(0, 8)}`)
  }

  /** Presses Update and follows it to the end, noting how long the server did not answer. */
  async function apply(commit) {
    await offer(commit)
    await update('apply', commit)
    let downSince = null
    let downSeconds = 0
    const deadline = Date.now() + 45 * 60_000
    while (Date.now() < deadline) {
      await sleep(1500)
      const answering = await served()
      if (!answering) {
        downSince ??= Date.now()
      } else if (downSince) {
        downSeconds += (Date.now() - downSince) / 1000
        downSince = null
      }
      const state = await update('status')
      if (state.phase === 'idle' || state.phase === 'failed') {
        return { ...state, downSeconds: Math.round(downSeconds), served: await served() }
      }
    }
    throw new Error('The update did not finish within 45 minutes')
  }

  const launcher = (action) => script('orca-win.ps1', ['-Action', action, '-Name', 'build', '-Mode', 'backend'])
  return {
    start: () => launcher('start'),
    rollback: () => script(join('release', 'update-build.ps1'), ['-Action', 'rollback', '-Execute', '-Mode', 'backend', '-PreserveDaemon']),
    apply,
    publish: (id) => script(join('release', 'update-build.ps1'), ['-Action', 'publish', '-Commit', id, '-Mode', 'backend', '-Execute', '-PreserveDaemon']),
    stage: (commit) =>
      script(join('release', 'update-build.ps1'), ['-Action', 'stage', '-Commit', commit, '-Mode', 'backend', '-Backend', 'build', '-Execute']),
    served,
    stop() {
      const result = launcher('stop')
      // Anything still running out of the copy (the update service) is ours.
      stopProcessesUnder(paths.work)
      return result
    }
  }
}

/**
 * Stops what this copy started. A process counts only if its program file sits inside the copy's own folder
 * (its Node, pnpm and esbuild), never by name or command line, and every stop is printed with its creation time.
 */
export function stopProcessesUnder(work, { dryRun = false } = {}) {
  const quoted = `${work}\\`.replaceAll("'", "''")
  const out = execFileSync(
    powershell,
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.ExecutablePath -and $_.ExecutablePath.StartsWith('${quoted}', [StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { "$($_.ProcessId) $($_.CreationDate.ToString('o')) $($_.ExecutablePath)"; if (-not ${dryRun ? '$true' : '$false'}) { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } }`
    ]
  ).toString()
  const lines = out.split('\n').map((line) => line.trim()).filter(Boolean)
  console.log(`${dryRun ? 'Would stop' : 'Stopped'} ${lines.length} process(es) whose program file is inside ${work}`)
  for (const line of lines) {
    console.log(`  ${line}`)
  }
  return lines
}

/** Holds a build back until both free memory and free commit reach the figure. */
export async function waitForMemory(neededGiB) {
  const read = () =>
    execFileSync(powershell, ['-NoProfile', '-Command', '$o = Get-CimInstance Win32_OperatingSystem; [math]::Min($o.FreePhysicalMemory, $o.FreeVirtualMemory)'])
  for (let attempt = 0; Number(read()) / 1_048_576 < neededGiB; attempt += 1) {
    if (attempt % 6 === 0) {
      console.log(`${istTime()} waiting for ${neededGiB} GiB of free memory`)
    }
    if (attempt >= 360) {
      throw new Error(`Less than ${neededGiB} GiB of memory stayed free for an hour`)
    }
    await sleep(10_000)
  }
}

/** Samples free memory commit so the run can report its own peak. */
export function watchMemory() {
  let first = null
  let low = null
  const sample = () =>
    execFile(powershell, ['-NoProfile', '-Command', '(Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory'], (error, stdout) => {
      const gib = Number(stdout) / 1_048_576
      if (!error && gib > 0) {
        first ??= gib
        low = Math.min(low ?? gib, gib)
      }
    })
  sample()
  const timer = setInterval(sample, 10_000)
  return () => {
    clearInterval(timer)
    return first === null ? 'not measured' : `${(first - low).toFixed(1)} GiB of commit (includes anything else running)`
  }
}
